// The beats of a piece (PIANO.md §6.9): what the metronome clicks, and the bar
// that is counted in. Pure.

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

// The bar before this one, as long as its meter and at its beats, whatever is
// written there. Ahead of a pickup, what is missing of its bar; and a bar more
// where that would be over at once.
export function countIn(bars: readonly WrittenBar[], bar: number): Beat[] {
  const start = bars[bar]?.at ?? 0
  const full = barOf(bars[bar])
  const into = upbeat(bars, bar)
  const beats = fullBar(bars[bar])
  const from = start - into - (into < full * LEAST_COUNT - SAME ? full : 0)
  const bar1 = beats.map((beat) => ({ ...beat, at: from + beat.at }))
  const bar2 = bar1.map((beat) => ({ ...beat, at: beat.at + full }))
  return [...bar1, ...bar2].filter(({ at }) => at < start - SAME)
}
