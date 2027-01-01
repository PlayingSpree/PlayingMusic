// Fermatas (PIANO.md §6.9): where the music stands still, and until when. Pure.

import type { WrittenBar } from './written'

// Places this close, in whole notes, are the same one: thirds don't add up evenly.
const SAME = 1e-6

// All in whole notes, as a note's.
export interface Hold {
  since: number // where what is held starts
  from: number // the last note to start before it is over
  at: number // where it is over as written
  // The first note after it, which may come after a rest; null where there is none.
  next: number | null
  // Until the player goes on with that note. Otherwise it lasts twice as long as
  // written, and the music goes on by itself.
  waits: boolean
}

// The holds between two places, where these are all the notes that start there, and
// those of them that are the `player`'s. Fermatas that sound together are one, over
// with the first of them: the hands are held together, though one of them may have
// the longer note.
export function holdsIn(
  bars: readonly WrittenBar[],
  { start, end }: { start: number; end: number },
  starts: readonly number[],
  player: readonly number[] = [],
): Hold[] {
  const written = bars
    .flatMap(({ fermatas = [] }) => fermatas)
    .filter(({ at }) => at > start - SAME && at < end - SAME)
    .toSorted((a, b) => a.at - b.at)
  const held: { since: number; at: number }[] = []
  for (const fermata of written) {
    const over = Math.min(end, fermata.at + fermata.length)
    const last = held.at(-1)
    if (last && fermata.at < last.at - SAME) {
      last.since = fermata.at
      last.at = Math.min(last.at, over)
    } else held.push({ since: fermata.at, at: over })
  }
  const inOrder = starts.toSorted((a, b) => a - b)
  return held.map(({ since, at }) => {
    const next = inOrder.find((each) => each > at - SAME) ?? null
    return {
      ...{ since, at, next },
      from: Math.max(since, inOrder.findLast((s) => s < at - SAME) ?? since),
      waits:
        next !== null && player.some((each) => Math.abs(each - next) < SAME),
    }
  })
}
