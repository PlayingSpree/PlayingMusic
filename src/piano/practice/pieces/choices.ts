// What the player picks for a piece (PIANO.md §6.9): which hand is theirs, and
// which bars. Saved with the piece. Pure.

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
}

export const NEW_PIECE: Choices = { hands: 'both', bars: null }

// The right hand has the top staff, the left what is under it: a score doesn't
// say more than that.
export function playsStaff(hands: Hands, staff: number): boolean {
  return hands === 'both' || (hands === 'right') === (staff === 0)
}

export const inBars = (bar: number, { from, to }: BarRange): boolean =>
  bar >= from && bar <= to
