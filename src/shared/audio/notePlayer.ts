// The piano-ish voice for notes the app plays itself (DESIGN.md §5): Melodies'
// test notes and Ear's hidden chords. Every note's start and length are known
// up front, so a whole cue is scheduled on the audio clock at once. The
// player's own keys have a voice of their own (piano/audio/piano.ts), which
// follows noteOn/noteOff instead.

import {
  sharedAudioContext,
  volumeGain,
  type SharedAudioContext,
} from './context'

// A note to play, `atMs` after the call.
export interface PlayedNote {
  midi: number
  atMs: number
  durationMs: number
}

// Headroom between scheduling and the first note, so it isn't clipped.
const LEAD_SECONDS = 0.03
// How far ahead notes are handed to the audio clock. Any cue fits in it whole; a
// long piece goes in turns, as thousands of waiting oscillators would stutter.
const AHEAD_SECONDS = 20
const ATTACK_SECONDS = 0.008
const PEAK = 0.25
const SUSTAIN_LEVEL = 0.25 // fraction of peak the note decays toward
const DECAY_TIME_CONSTANT = 0.4
const RELEASE_SECONDS = 0.25
// silence() fades a note out over CUT_SECONDS, starting CUT_LEAD_SECONDS
// ahead: iOS renders audio in large chunks, so the next few tens of ms may
// already be computed by the time a tap is handled. A fade starting at
// currentTime would lose its head there and drop in one jump — a pop.
const CUT_LEAD_SECONDS = 0.05
const CUT_SECONDS = 0.12
const MASTER_LEVEL = 0.5

// A simple piano-ish patch: fundamental (triangle) plus two upper partials
// (sine), gains normalized to sum to 1 so PEAK is the note's actual ceiling —
// not inflated by the harmonic stack.
const HARMONICS: ReadonlyArray<{
  multiple: number
  type: OscillatorType
  gain: number
}> = [
  { multiple: 1, type: 'triangle', gain: 0.65 },
  { multiple: 2, type: 'sine', gain: 0.25 },
  { multiple: 3, type: 'sine', gain: 0.1 },
]

// The standard MIDI-note-to-frequency formula, A4 (69) = 440 Hz.
export function frequencyOf(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}

// Each voice runs envelope → cut → master. The envelope shapes the note; the
// cut stays at 1 until silence() fades it out. Cutting a note by rescheduling
// its envelope instead would pop on iOS Safari, which can jump the gain when
// automation in progress is cancelled.
interface Voice {
  oscillators: OscillatorNode[]
  cut: GainNode
  startsAt: number
  endsAt: number // context time its release is over
}

export class NotePlayer {
  private readonly shared: SharedAudioContext
  private master: GainNode | null = null
  private volume = 1
  private voices: Voice[] = []
  private readonly waiting = new Set<ReturnType<typeof setTimeout>>()

  constructor(shared: SharedAudioContext = sharedAudioContext) {
    this.shared = shared
  }

  // Lazy, created once against whichever context is currently running —
  // the note-volume setting, and a cap on the summed loudness of overlaps.
  private masterGain(ctx: AudioContext): GainNode {
    if (this.master === null) {
      this.master = ctx.createGain()
      this.master.gain.value = MASTER_LEVEL * volumeGain(this.volume)
      this.master.connect(ctx.destination)
    }
    return this.master
  }

  setVolume(volume: number): void {
    this.volume = volume
    if (this.master) {
      this.master.gain.value = MASTER_LEVEL * volumeGain(volume)
    }
  }

  // Dropped, not queued, while the context isn't running: a late note
  // would land on the wrong prompt. `at` is a moment of the audio clock to count
  // the notes' offsets from, in seconds, for what has to keep a beat.
  play(notes: readonly PlayedNote[], at?: number): void {
    const ctx = this.shared.running()
    if (ctx === null) return
    const now = ctx.currentTime
    this.voices = this.voices.filter((voice) => voice.endsAt > now)
    this.strikeFrom(ctx, notes, at ?? now + LEAD_SECONDS)
  }

  private strikeFrom(
    ctx: AudioContext,
    notes: readonly PlayedNote[],
    start: number,
  ): void {
    const until = ctx.currentTime + AHEAD_SECONDS
    const later: PlayedNote[] = []
    for (const note of notes) {
      const at = start + note.atMs / 1000
      if (at > until) later.push(note)
      else this.strike(ctx, note.midi, at, note.durationMs / 1000)
    }
    if (later.length === 0) return
    const timer = setTimeout(
      () => {
        this.waiting.delete(timer)
        const now = ctx.currentTime
        this.voices = this.voices.filter((voice) => voice.endsAt > now)
        this.strikeFrom(ctx, later, start)
      },
      (AHEAD_SECONDS * 1000) / 2,
    )
    this.waiting.add(timer)
  }

  // Take back the notes that haven't started, and let the others ring.
  dropWaiting(): void {
    for (const timer of this.waiting) clearTimeout(timer)
    this.waiting.clear()
    const ctx = this.shared.current()
    if (ctx === null) return
    const now = ctx.currentTime
    // Stopped ahead of its start, a note never sounds.
    this.voices = this.voices.filter(({ startsAt, oscillators }) => {
      if (startsAt <= now + CUT_LEAD_SECONDS) return true
      for (const osc of oscillators) osc.stop(now)
      return false
    })
  }

  // Cut every note, sounding or still scheduled, whatever the context's state:
  // a stopped context's clock stands still, so a note left scheduled on it
  // would play on after it runs again, over whatever comes next.
  silence(): void {
    for (const timer of this.waiting) clearTimeout(timer)
    this.waiting.clear()
    const ctx = this.shared.current()
    if (ctx === null) return
    if (ctx.state !== 'running') {
      // Nothing is rendering, so no fade is needed: a stop at the frozen
      // clock takes effect before the first sound once it runs again.
      for (const voice of this.voices) {
        for (const osc of voice.oscillators) osc.stop(ctx.currentTime)
      }
      this.voices = []
      return
    }
    const from = ctx.currentTime + CUT_LEAD_SECONDS
    const end = from + CUT_SECONDS
    for (const voice of this.voices) {
      // Fade from wherever the envelope is to silence, then stop. A note
      // that hasn't started is stopped before its start, so it never sounds.
      voice.cut.gain.setValueAtTime(1, from)
      voice.cut.gain.linearRampToValueAtTime(0, end)
      for (const osc of voice.oscillators) osc.stop(end)
    }
    this.voices = []
  }

  private strike(
    ctx: AudioContext,
    midi: number,
    start: number,
    duration: number,
  ): void {
    const end = start + duration
    const envelope = ctx.createGain()
    envelope.gain.value = 0
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(PEAK, start + ATTACK_SECONDS)
    envelope.gain.setTargetAtTime(
      PEAK * SUSTAIN_LEVEL,
      start + ATTACK_SECONDS,
      DECAY_TIME_CONSTANT,
    )
    // Five time constants is ~-43 dB: silent by the oscillators' stop.
    envelope.gain.setTargetAtTime(0, end, RELEASE_SECONDS / 5)
    const cut = ctx.createGain()
    cut.gain.value = 1
    envelope.connect(cut)
    cut.connect(this.masterGain(ctx))

    const frequency = frequencyOf(midi)
    const oscillators = HARMONICS.map(({ multiple, type, gain }) => {
      const osc = ctx.createOscillator()
      osc.type = type
      osc.frequency.value = frequency * multiple
      const harmonicGain = ctx.createGain()
      harmonicGain.gain.value = gain
      osc.connect(harmonicGain)
      harmonicGain.connect(envelope)
      osc.start(start)
      osc.stop(end + RELEASE_SECONDS)
      return osc
    })
    this.voices.push({
      oscillators,
      cut,
      startsAt: start,
      endsAt: end + RELEASE_SECONDS,
    })
  }
}
