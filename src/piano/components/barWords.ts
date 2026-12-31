// How the bars of a piece are spoken of (PIANO.md §6.9).

import {
  barBeats,
  barLength,
  barNumber,
  isCut,
  type BarRange,
  type BarState,
  type MapBar,
  type WrittenBar,
} from '../practice/pieces'

export const countOf = (map: readonly MapBar[], state: BarState): number =>
  map.filter((bar) => bar.state === state).length

// "27 of 32 bars clean".
export function barsClean(map: readonly MapBar[]): string {
  const bars = map.length === 1 ? 'bar' : 'bars'
  return `${countOf(map, 'clean')} of ${map.length} ${bars} clean`
}

// Without this a piece half played would read as one half wrong.
export function barsToCome(map: readonly MapBar[]): string | null {
  const left = countOf(map, 'new')
  return left > 0 ? `${left} not played yet` : null
}

// The beat of its bar an end of a loop is in: the one it starts in, or the last
// it has some of. Null where the bar has none before it, as a short pickup.
function beatOf(
  bars: readonly WrittenBar[],
  { from, to, start = 0, end }: BarRange,
  which: 'start' | 'end',
): number | null {
  const isStart = which === 'start'
  const bar = isStart ? from : to
  const within = isStart ? start + 1e-6 : (end ?? barLength(bars, to)) - 1e-6
  const at = (bars[bar]?.at ?? 0) + within
  const beat = barBeats(bars, bar).findLast(
    (each) => each.at < at && each.click !== 'between',
  )
  return beat?.count ?? null
}

// "4 beat 3", or "4" for the whole bar.
export function loopEndNamed(
  bars: readonly WrittenBar[],
  loop: BarRange,
  which: 'start' | 'end',
): string {
  const isStart = which === 'start'
  const number = `${barNumber(bars, isStart ? loop.from : loop.to)}`
  const cut = isStart ? loop.start : loop.end
  const beat = cut === undefined ? null : beatOf(bars, loop, which)
  return beat === null ? number : `${number} beat ${beat}`
}

// "5–6", by the numbers printed on the score, or "4 beat 4 – 6".
export function barNumbers(
  bars: readonly WrittenBar[],
  loop: BarRange,
): string {
  const numbers = [loop.from, loop.to].map((bar) => barNumber(bars, bar))
  // The two halves of a split bar have one number.
  const [first, last] = [...new Set(numbers)]
  if (!isCut(loop)) return last === undefined ? `${first}` : `${first}–${last}`
  if (last === undefined) {
    const beats = (['start', 'end'] as const).map((end) =>
      beatOf(bars, loop, end),
    )
    const [a, b] = new Set(beats.filter((beat) => beat !== null))
    if (a === undefined) return `${first}`
    return b === undefined ? `${first} beat ${a}` : `${first} beats ${a}–${b}`
  }
  return (['start', 'end'] as const)
    .map((end) => loopEndNamed(bars, loop, end))
    .join(' – ')
}

export const barsNamed = (
  bars: readonly WrittenBar[],
  range: BarRange,
): string =>
  `${barNumber(bars, range.from) === barNumber(bars, range.to) ? 'bar' : 'bars'} ${barNumbers(bars, range)}`
