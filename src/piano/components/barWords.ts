// How the bars of a piece are spoken of (PIANO.md §6.9).

import {
  barBeats,
  barLength,
  barNumber,
  handOf,
  isCut,
  noteCount,
  type BarRange,
  type BarState,
  type Kept,
  type MapBar,
  type WrittenBar,
  type WrittenNote,
} from '../practice/pieces'
import { LETTERS, noteName, pitchClass } from '../theory'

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

export function ordinal(count: number): string {
  const teens = Math.floor(count / 10) % 10 === 1
  const ending = teens ? undefined : { 1: 'st', 2: 'nd', 3: 'rd' }[count % 10]
  return `${count}${ending ?? 'th'}`
}

const NATURALS = [0, 2, 4, 5, 7, 9, 11]

// A written note by its own spelling, without its octave.
function pitchNamed({ step, midi }: WrittenNote): string {
  const letter = step % 7
  const natural = NATURALS[letter] ?? 0
  // From half an octave under to half an octave over: an 8va is written away
  // from where it sounds.
  const accidental = ((((midi - natural + 6) % 12) + 12) % 12) - 6
  return noteName({
    letter: LETTERS[letter] ?? 'C',
    accidental,
    pc: pitchClass(midi),
  })
}

// "Bar 11, right hand · 3rd note · D".
export function noteNamed(
  among: readonly WrittenNote[],
  bars: readonly WrittenBar[],
  note: WrittenNote,
  hands: boolean,
): string {
  const hand = hands ? `, ${handOf(note)} hand` : ''
  const count = ordinal(noteCount(among, note))
  return `Bar ${barNumber(bars, note.bar)}${hand} · ${count} note · ${pitchNamed(note)}`
}

// What a new file has done to the finger numbers.
export function fingersKept({ kept, of }: Kept): string {
  if (of === 1) return 'Your finger number is gone: its note has changed.'
  if (kept === 0) {
    return `None of your ${of} finger numbers kept. Their notes have changed.`
  }
  const others = of - kept === 1 ? 'The other note has' : 'The other notes have'
  return `${kept} of your ${of} finger numbers kept. ${others} changed.`
}
