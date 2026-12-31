// A loop that starts or ends inside a bar (PIANO.md §6.9), as for a pickup: what
// is in it, and where its ends can be put. Pure.

import { inBars, type BarRange } from './choices'
import { barLength } from './meter'
import type { WrittenBar, WrittenNote } from './written'

// Places this close, in whole notes, are the same one: thirds don't add up evenly.
const SAME = 1e-6

type Bars = readonly WrittenBar[]

export const isCut = ({ start, end }: BarRange): boolean =>
  start !== undefined || end !== undefined

// Where a loop starts, and where it is over, in whole notes from the start of the
// piece.
export const startOf = (bars: Bars, { from, start = 0 }: BarRange): number =>
  (bars[from]?.at ?? 0) + start

export const endOf = (bars: Bars, { to, end }: BarRange): number =>
  (bars[to]?.at ?? 0) + (end ?? barLength(bars, to))

export function inLoop(
  { bar, at }: Pick<WrittenNote, 'bar' | 'at'>,
  loop: BarRange,
  bars: Bars,
): boolean {
  if (!inBars(bar, loop)) return false
  const { from, to, start, end } = loop
  if (start !== undefined && bar === from && at < startOf(bars, loop) - SAME) {
    return false
  }
  return end === undefined || bar < to || at < endOf(bars, loop) - SAME
}

// What is left of it from a bar on.
export function fromBar(loop: BarRange, bar: number): BarRange {
  if (bar <= loop.from) return loop
  const { to, end } = loop
  return { from: bar, to, ...(end !== undefined && { end }) }
}

// Without an end that isn't inside its bar: the file may have been replaced since.
export function fitLoop(loop: BarRange, bars: Bars): BarRange {
  const { from, to, start, end } = loop
  const isIn = (bar: number, place: number | undefined) =>
    place === undefined || place < barLength(bars, bar) - SAME
  if (isIn(from, start) && isIn(to, end)) return loop
  return {
    ...{ from, to },
    ...(start !== undefined && isIn(from, start) && { start }),
    ...(end !== undefined && isIn(to, end) && { end }),
  }
}

// Every place inside a bar where a note starts, by bar, and all of them in order.
// A tie's later half starts nothing, and a grace note goes with its note.
function noteStarts(notes: readonly WrittenNote[]) {
  const all: number[] = []
  const inBar = new Map<number, number[]>()
  const starts = notes
    .filter(({ kind }) => kind === 'note')
    .toSorted((a, b) => a.at - b.at)
  for (const { bar, at } of starts) {
    if (at - (all.at(-1) ?? -Infinity) < SAME) continue
    all.push(at)
    inBar.set(bar, [...(inBar.get(bar) ?? []), at])
  }
  return { all, inBar }
}

// The same loop with each other start it can have, first to last: a bar line or a
// note, with something left to play.
export function loopStarts(
  notes: readonly WrittenNote[],
  bars: Bars,
  loop: BarRange,
): BarRange[] {
  const { all, inBar } = noteStarts(notes)
  const over = endOf(bars, loop)
  const last = all.findLast((at) => at < over - SAME) ?? -Infinity
  const { to, end } = loop
  const rest = { to, ...(end !== undefined && { end }) }
  return bars
    .slice(0, to + 1)
    .flatMap(({ at }, from) => [
      ...(at < last + SAME ? [{ from, ...rest }] : []),
      ...(inBar.get(from) ?? [])
        .filter((note) => note > at + SAME && note < last + SAME)
        .map((note) => ({ from, start: note - at, ...rest })),
    ])
}

// And with each other end: a bar line, or just before a note.
export function loopEnds(
  notes: readonly WrittenNote[],
  bars: Bars,
  loop: BarRange,
): BarRange[] {
  const { all, inBar } = noteStarts(notes)
  const begins = startOf(bars, loop)
  const first = all.find((at) => at > begins - SAME) ?? Infinity
  const { from, start } = loop
  const rest = { from, ...(start !== undefined && { start }) }
  return bars.flatMap(({ at }, to) => {
    if (to < from) return []
    return [
      ...(inBar.get(to) ?? [])
        .filter((note) => note > at + SAME && note > first + SAME)
        .map((note) => ({ ...rest, to, end: note - at })),
      ...(at + barLength(bars, to) > first + SAME ? [{ ...rest, to }] : []),
    ]
  })
}
