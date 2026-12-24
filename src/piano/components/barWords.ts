// How the bars of a piece are spoken of (PIANO.md §6.9).

import {
  barNumber,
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

// "5–6", by the numbers printed on the score.
export const barNumbers = (
  bars: readonly WrittenBar[],
  { from, to }: BarRange,
): string =>
  // The two halves of a split bar have one number.
  [...new Set([from, to].map((bar) => barNumber(bars, bar)))].join('–')

export const barsNamed = (
  bars: readonly WrittenBar[],
  range: BarRange,
): string =>
  `${barNumber(bars, range.from) === barNumber(bars, range.to) ? 'bar' : 'bars'} ${barNumbers(bars, range)}`
