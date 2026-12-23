// How close to its moment a key has to come: every allowance Course makes, in
// one place, to be tuned by playing (PIANO.md §6.11). All in milliseconds.

// On time, early or late.
export const ON_TIME_MS = 200
// Where notes come fast, less: this share of the way to the next one, so that a
// key is never on time for two of them.
export const ON_TIME_SHARE = 0.45

// Past that and up to here, the key was meant for this moment, but early or
// late. Beyond it the note was missed, and the key belongs to nothing.
export const REACH_MS = 450
export const REACH_SHARE = 0.9

// A rolled chord may take this long to come together.
export const ROLL_MS = 500

// A key is told of a little after it was pressed. A moment stays open this much
// longer, so that a late message is never a missed note.
export const DELIVERY_MS = 60

export interface Allowance {
  onTime: number
  reach: number
}

// `gap` is how far the nearest other moment is.
export function allowanceFor(gap: number): Allowance {
  const onTime = Math.min(ON_TIME_MS, gap * ON_TIME_SHARE)
  return { onTime, reach: Math.min(REACH_MS, gap * REACH_SHARE) }
}
