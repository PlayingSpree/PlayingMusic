// How much of the piano the player has (PIANO.md §6.9). Pure.

import type { WrittenNote } from './written'

export interface KeyRange {
  low: number
  high: number
}

export const KEYBOARD_SIZES = [49, 61, 76, 88] as const
export type KeyboardSize = (typeof KEYBOARD_SIZES)[number]

const RANGES: Record<KeyboardSize, KeyRange> = {
  49: { low: 36, high: 84 }, // C2–C6
  61: { low: 36, high: 96 }, // C2–C7
  76: { low: 28, high: 103 }, // E1–G7
  88: { low: 21, high: 108 }, // A0–C8
}

// Until they say, the smallest: a piece inside it is playable on any.
export function keyRange(size: KeyboardSize | null): KeyRange {
  return RANGES[size ?? 49]
}

export function onKeyboard(midi: number, { low, high }: KeyRange): boolean {
  return midi >= low && midi <= high
}

// Whether the keyboard's size makes a difference to these notes.
export function needsKeyboardSize(notes: readonly WrittenNote[]): boolean {
  const smallest = keyRange(null)
  return notes.some(
    ({ kind, midi }) => kind === 'note' && !onKeyboard(midi, smallest),
  )
}
