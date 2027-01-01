// The beats of a piece (PIANO.md §6.9): what the metronome clicks, and the bar
// that is counted in. Pure.

import type { BarRange } from './choices'
import type { WrittenBar } from './written'

// The first of a bar, a beat, or what is between two beats.
export type Click = 'bar' | 'beat' | 'between'

export interface Beat {
  at: number // in whole notes, as a note's
  click: Click
  count: number // which beat of its bar, from 1
}

type Meter = NonNullable<WrittenBar['meter']>

const COMMON_TIME: Meter = { beats: 4, unit: 4 }
const SAME = 1e-6
// A count-in of less than this, in bars, isn't one.
const LEAST_COUNT = 0.5

const meterOf = (bar: WrittenBar | undefined): Meter =>
  bar?.meter ?? COMMON_TIME

const barOf = (bar: WrittenBar | undefined): number => {
  const { beats, unit } = meterOf(bar)
  return beats / unit
}

// How long a bar lasts as written, which a pickup's meter doesn't tell.
export function barLength(bars: readonly WrittenBar[], bar: number): number {
  const [here, next] = [bars[bar], bars[bar + 1]]
  if (here?.length !== undefined) return here.length
  return here && next ? next.at - here.at : barOf(here)
}

// How many units there are to each beat. In eighths they come in threes, as in
// 6/8, or as the score says, 3+3+2; where it only says 5 or 7, as is usual.
export function beatGroups({ beats, unit, groups }: Meter): number[] {
  const each = Array.from({ length: beats }, () => 1)
  if (unit < 8) return each
  if (groups !== undefined) return [...groups]
  if (beats <= 3) return each
  if (beats % 3 === 0) return Array.from({ length: beats / 3 }, () => 3)
  if (beats === 8) return [3, 3, 2]
  if (beats === 5) return [3, 2]
  const pairs = Array.from({ length: Math.floor(beats / 2) }, () => 2)
  return beats % 2 === 0 ? pairs : [...pairs.slice(1), 3]
}

// The beats of one full bar from its start. Uneven ones are only countable with
// what is between them.
function fullBar(bar: WrittenBar | undefined): Beat[] {
  const { unit } = meterOf(bar)
  const groups = beatGroups(meterOf(bar))
  const uneven = new Set(groups).size > 1
  const beats: Beat[] = []
  let units = 0
  groups.forEach((size, i) => {
    beats.push({
      at: units / unit,
      click: i === 0 ? 'bar' : 'beat',
      count: i + 1,
    })
    for (let k = 1; uneven && k < size; k++) {
      beats.push({ at: (units + k) / unit, click: 'between', count: i + 1 })
    }
    units += size
  })
  return beats
}

// How far into its meter a bar begins: a pickup is the end of a bar, and so is the
// second half of one that a repeat or a line has split.
export function upbeat(bars: readonly WrittenBar[], bar: number): number {
  const known = bars[bar]?.upbeat
  if (known !== undefined) return known
  const missing = (i: number) =>
    Math.max(0, barOf(bars[i]) - barLength(bars, i))
  const here = missing(bar)
  if (here < SAME || bar === 0) return here < SAME ? 0 : here
  const before = barLength(bars, bar - 1)
  const split =
    Math.abs(before + barLength(bars, bar) - barOf(bars[bar])) < SAME
  return split && upbeat(bars, bar - 1) === 0 ? here : 0
}

export function barBeats(bars: readonly WrittenBar[], bar: number): Beat[] {
  const start = bars[bar]?.at ?? 0
  const into = upbeat(bars, bar)
  const length = barLength(bars, bar)
  return fullBar(bars[bar]).flatMap((beat) => {
    const at = beat.at - into
    return at > -SAME && at < length - SAME ? [{ ...beat, at: start + at }] : []
  })
}

// How far into its meter a place in a bar is, given in whole notes from the bar's
// start. The end of a full bar is the start of the next.
function intoMeter(
  bars: readonly WrittenBar[],
  bar: number,
  place: number,
): number {
  const full = barOf(bars[bar])
  const into = (upbeat(bars, bar) + place) % full
  return into < SAME || full - into < SAME ? 0 : into
}

// The bar before this one, as long as its meter and at its beats, whatever is
// written there. Ahead of a pickup, or of a place inside the bar, what is missing
// of its bar; and a bar more where that would be over at once.
export function countIn(
  bars: readonly WrittenBar[],
  bar: number,
  place = 0,
): Beat[] {
  const start = (bars[bar]?.at ?? 0) + place
  const full = barOf(bars[bar])
  const into = intoMeter(bars, bar, place)
  const beats = fullBar(bars[bar])
  const from = start - into - (into < full * LEAST_COUNT - SAME ? full : 0)
  const bar1 = beats.map((beat) => ({ ...beat, at: from + beat.at }))
  const bar2 = bar1.map((beat) => ({ ...beat, at: beat.at + full }))
  return [...bar1, ...bar2].filter(({ at }) => at < start - SAME)
}

// What comes between a loop's end and its start again, so that the beat goes on in
// whole bars: the rest of the bar it is over in, and what the start needs ahead of
// it, which is a count-in or only the beats missing. `length` is how long that
// takes, and the beats are placed as those of countIn. A loop of full bars has
// nothing to make up for, but one from a pickup bar does.
export function betweenPasses(
  bars: readonly WrittenBar[],
  loop: BarRange,
  countsIn: boolean,
): { length: number; beats: Beat[] } {
  const { from, to, start: place = 0, end } = loop
  const start = (bars[from]?.at ?? 0) + place
  const counted = countsIn ? countIn(bars, from, place) : []
  const into = intoMeter(bars, from, place)
  const full = barOf(bars[to])
  const length = barLength(bars, to)
  // A bar written longer than its meter is over at its end all the same.
  const isLong = end === undefined && length > full + SAME
  const over = isLong ? 0 : intoMeter(bars, to, end ?? length)
  const beats = fullBar(bars[to]).filter(({ at }) => at > over - SAME)
  const sameMeter = full === barOf(bars[from])
  if (!countsIn && sameMeter && over < into + SAME) {
    // In one and the same bar.
    return {
      length: Math.max(0, into - over),
      beats: beats
        .filter(({ at }) => at < into - SAME)
        .map((beat) => ({ ...beat, at: start - into + beat.at })),
    }
  }
  const lead = countsIn
    ? counted
    : fullBar(bars[from])
        .filter(({ at }) => at < into - SAME)
        .map((beat) => ({ ...beat, at: start - into + beat.at }))
  const leadsFrom = lead[0]?.at ?? start
  const rest = over > 0 ? full - over : 0
  return {
    length: start - leadsFrom + rest,
    beats: [
      ...(rest > 0 ? beats : []).map((beat) => ({
        ...beat,
        at: leadsFrom - full + beat.at,
      })),
      ...lead,
    ],
  }
}
