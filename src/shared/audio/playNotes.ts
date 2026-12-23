// The app-wide note player at the shared Note volume (DESIGN.md §2): Ear's
// hidden chords, Reading's and Pieces' Listen, the hand Pieces leaves out, the
// hand and tune Course plays along with, and the volume's own test.
// Melodies plays through its Sound interface, at the same volume.

import { appStore } from '../appStore'
import { NotePlayer, type PlayedNote } from './notePlayer'

const player = new NotePlayer()
player.setVolume(appStore.getState().noteVolume)
appStore.subscribe((next, prev) => {
  if (next.noteVolume !== prev.noteVolume) player.setVolume(next.noteVolume)
})

// Plays these in place of whatever was still sounding. With `along` that rings
// on and only what was still to come goes: an accompaniment, handed over a few
// notes at a time.
export function playNotes(
  notes: readonly PlayedNote[],
  { along = false } = {},
): void {
  if (along) player.dropWaiting()
  else player.silence()
  player.play(notes)
}

// Adds one at a moment of the audio clock, in seconds.
export function playNoteAt(note: PlayedNote, at: number): void {
  player.play([{ ...note, atMs: 0 }], at)
}

export function silenceNotes(): void {
  player.silence()
}
