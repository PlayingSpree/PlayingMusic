// Test-only: someone at the keyboard, playing bars as they are written.

import type { Hand } from '../../theory'
import { notesToPlay } from './hands'
import type { LaidNote } from './layOut'
import type { BarRun, PlacedBar } from './run'

export interface KeyPress {
  note: number
  at: number
}

export interface Playing {
  hands?: readonly Hand[]
  off?: number // ms, every note this much late
  // Other keys for a note, or none.
  as?: (note: LaidNote) => readonly number[]
}

export function keysFor(
  { notes, at, countMs }: PlacedBar,
  { hands = ['rh', 'lh'], off = 0, as = notesToPlay }: Playing = {},
): KeyPress[] {
  return notes
    .filter((note) => hands.includes(note.hand) && !note.optional)
    .flatMap((note) =>
      as(note).map((key) => ({ note: key, at: at + note.at * countMs + off })),
    )
}

// Presses keys in the order of time, the clock moving in between.
export function pressAll(run: BarRun, keys: readonly KeyPress[]): void {
  for (const { note, at } of [...keys].sort((a, b) => a.at - b.at)) {
    run.press(note, at)
  }
}
