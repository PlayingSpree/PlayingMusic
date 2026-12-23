// What the player picks for a piece (PIANO.md §6.9): which hand is theirs, and
// which bars, and whether the music waits. Saved with the piece. Pure.

export const HANDS = ['left', 'both', 'right'] as const
export type Hands = (typeof HANDS)[number]

// From its first bar to its last, by their place in the piece.
export interface BarRange {
  from: number
  to: number
}

export interface Choices {
  hands: Hands
  bars: BarRange | null // a loop; null is the whole piece
  pace: Pace
  speed: number // in time, percent of the written tempo
}

export const PACES = ['waits', 'time'] as const
export type Pace = (typeof PACES)[number]

export const SPEED_STEP = 5
export const SLOWEST_SPEED = 20
export const FASTEST_SPEED = 120

export const NEW_PIECE: Choices = {
  hands: 'both',
  bars: null,
  pace: 'waits',
  speed: 60,
}

export const isSpeed = (value: unknown): value is number =>
  typeof value === 'number' &&
  value >= SLOWEST_SPEED &&
  value <= FASTEST_SPEED &&
  value % SPEED_STEP === 0

// The right hand has the top staff, the left what is under it: a score doesn't
// say more than that.
export function playsStaff(hands: Hands, staff: number): boolean {
  return hands === 'both' || (hands === 'right') === (staff === 0)
}

export const inBars = (bar: number, { from, to }: BarRange): boolean =>
  bar >= from && bar <= to
