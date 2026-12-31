// Where the ends of a loop are on the score (PIANO.md §6.9).

import type { BarRange, PlayedPiece } from '../practice/pieces'
import type { Engraving } from './engrave'

const SAME = 1e-6

export type LoopEndName = 'start' | 'end'

export interface Place {
  x: number
  top: number // of its line's staves
  bottom: number
}

// Where an end is on the page. One inside a bar goes just ahead of a note: the
// first one played, or the first one not.
export function placeOfEnd(
  engraving: Engraving,
  { notes, bars }: PlayedPiece,
  loop: BarRange,
  end: LoopEndName,
): Place | null {
  const [index, within] =
    end === 'start' ? [loop.from, loop.start] : [loop.to, loop.end]
  const box = engraving.bar(index)
  if (box === null) return null
  const { top, bottom } = box
  if (within === undefined) {
    return { x: end === 'start' ? box.left : box.right, top, bottom }
  }
  const at = (bars[index]?.at ?? 0) + within
  const heads = notes.flatMap((note) =>
    note.bar === index && Math.abs(note.at - at) < SAME
      ? (engraving.head(note) ?? [])
      : [],
  )
  // Nothing there after all, in a file that has been replaced.
  if (heads.length === 0) return null
  const x = Math.min(...heads.map(({ left }) => left)) - engraving.step * 1.6
  return { x: Math.max(box.left, x), top, bottom }
}
