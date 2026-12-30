// The piano side's platform edge (PIANO.md §8): the MIDI source, and what
// listens to it. The stores stay decoupled — practice knows nothing about
// MIDI, only about held-note sets.

import {
  SimulatedMidiSource,
  WebMidiSource,
  attachQwertyKeys,
  type MidiSource,
} from './midi'
import { chime, metronome, piano, primeOnFirstGesture } from './audio'
import { playNotes, silenceNotes } from '../shared/audio/playNotes'
import { earNotes } from './practice'
import { courseStore } from './store/courseStore'
import { knownStore } from './store/knownStore'
import { midiStore } from './store/midiStore'
import { piecesStore } from './store/piecesStore'
import { practiceStore } from './store/practiceStore'
import { readingStore } from './store/readingStore'
import { routineStore } from './store/routineStore'
import { settingsStore } from './store/settingsStore'

const simulated =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('midi') === 'sim'

export function midiAvailable(): boolean {
  return (
    simulated ||
    (typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator)
  )
}

function createSource(): MidiSource {
  if (simulated) {
    const sim = new SimulatedMidiSource([
      { id: 'sim', name: "Simulated keyboard (QWERTY A–', Z/X octave)" },
    ])
    attachQwertyKeys(sim)
    return sim
  }
  return new WebMidiSource()
}

// Module-level singleton, like the stores: a source created per mount would
// mean the piano sound's subscription and midiStore's own initialize() could
// end up on two different instances under StrictMode's double-invoke.
let source: MidiSource | null = null

// Asks for the keyboard. Called when the piano side is opened rather than at
// startup, so a Melodies-only player never sees the MIDI permission prompt
// (DESIGN.md §2). Safe to call again.
export function startMidi(): void {
  if (source !== null) return
  source = createSource()
  void midiStore.getState().initialize(source)

  // Piano: voices the user's own key presses with velocity (§9); noteOff
  // always forwards regardless of the setting so toggling it off mid-hold
  // can't leave a note ringing.
  source.subscribe((event) => {
    if (event.kind === 'noteOn') {
      if (settingsStore.getState().settings.pianoSoundEnabled) {
        piano.noteOn(event.note, event.velocity)
      }
    } else if (event.kind === 'noteOff') {
      piano.noteOff(event.note)
    }
  })

  // The context is primed on the first gesture because autoplay policy
  // doesn't count MIDI input as one, and priming is shared by every
  // instrument (§9).
  if (midiAvailable()) primeOnFirstGesture()
}

// Every held-set change is judged (§6.2, a page's by §6.8, a piece's by §6.9) and
// feeds active-time tracking (§7).
// `elsewhere` says a session is running on the other side, or another window is
// in use: the same minutes must not count twice (DESIGN.md §3). Returns a
// cleanup.
export function connectPiano(elsewhere: () => boolean): () => void {
  // What was passed on last: keys let go elsewhere are still down in it.
  let heard = midiStore.getState().heldNotes
  const unsubscribeMidi = midiStore.subscribe((state, prev) => {
    if (state.heldNotes !== prev.heldNotes && !elsewhere()) {
      // Those come up first, or pressing one of them again would be no press.
      const still = new Set([...heard].filter((n) => prev.heldNotes.has(n)))
      if (still.size < heard.size) {
        practiceStore.getState().onHeldChange(still)
        readingStore.getState().onHeldChange(still)
        courseStore.getState().onHeldChange(still, state.heldAt)
        piecesStore.getState().onHeldChange(still)
        knownStore.getState().onHeldChange(still)
        routineStore.getState().onHeldChange(still)
      }
      heard = state.heldNotes
      practiceStore.getState().onHeldChange(state.heldNotes)
      readingStore.getState().onHeldChange(state.heldNotes)
      courseStore.getState().onHeldChange(state.heldNotes, state.heldAt)
      piecesStore.getState().onHeldChange(state.heldNotes)
      knownStore.getState().onHeldChange(state.heldNotes)
      // Last, so the key that begins a thing isn't also its first note.
      routineStore.getState().onHeldChange(state.heldNotes)
    }
    // A device switch (or unplug) means the old device's noteOffs will
    // never arrive — silence anything still ringing from it.
    if (state.activeDeviceId !== prev.activeDeviceId) {
      piano.allNotesOff()
      // Nor is there anyone for the hand Pieces leaves out to go along with.
      const { open, listening } = piecesStore.getState()
      if (open !== null && !listening) silenceNotes()
    }
  })

  // Correct-chime: the transition into 'advancing' is exactly the ✔
  // moment (§6.2). Fire-and-forget, so the flash never waits on audio. Song
  // mode (§6.5) never enters 'advancing'; its beats drive the metronome click
  // and a bar's first match plays the same ✔ chime, both keyed off the
  // engine's monotonic counters.
  const unsubscribePractice = practiceStore.subscribe((state, prev) => {
    const chimeEnabled = () => settingsStore.getState().settings.chimeEnabled
    if (
      state.phase === 'advancing' &&
      prev.phase !== 'advancing' &&
      chimeEnabled()
    ) {
      chime.play()
    }
    // The hidden chord (§6.7) plays whatever *Piano sound on key press* says:
    // that is about the player's own keys.
    if (state.earSound !== prev.earSound) {
      if (state.earSound === null) silenceNotes()
      else playNotes(earNotes(state.earSound))
    }
    // So does a hidden song.
    if (state.findSound !== prev.findSound) {
      if (state.findSound === null) silenceNotes()
      else playNotes(state.findSound)
    }
    if (
      state.find?.phase === 'found' &&
      prev.find?.phase !== 'found' &&
      chimeEnabled()
    ) {
      chime.play()
    }
    if (state.song !== null) {
      if (state.song.beat !== prev.song?.beat) {
        metronome.tick(state.song.beatInBar === 0)
      }
      if (
        prev.song !== null &&
        state.song.hitCount > prev.song.hitCount &&
        chimeEnabled()
      ) {
        chime.play()
      }
    }
  })

  // Show what I know (§5.5) chimes on a ✔ as practice does.
  const unsubscribeKnown = knownStore.subscribe((state, prev) => {
    if (
      state.session?.phase === 'right' &&
      prev.session?.phase !== 'right' &&
      settingsStore.getState().settings.chimeEnabled
    ) {
      chime.play()
    }
  })

  return () => {
    unsubscribeMidi()
    unsubscribePractice()
    unsubscribeKnown()
  }
}
