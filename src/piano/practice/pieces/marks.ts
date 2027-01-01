// Which bars go wrong (PIANO.md §6.9). A bar has one mark, whichever hand or
// pace it was played with; a bar never played has none. Pure.

import type { BeatState } from '../beat'
import type { FollowState } from '../follow'
import type { BarRange } from './choices'
import { inBars } from './choices'
import type { PieceSpot } from './spots'

// This many clean passes in a row clear a mark.
export const CLEAN_PASSES = 3
// The longest loop the map suggests: past this it is no longer the hard bit.
export const SUGGESTED_BARS = 4

export interface BarMark {
  bar: number
  slips: number // since the mark appeared; 0 is a clean bar
  clean: number // clean passes in a row since the last slip
}

// What one pass has done to one bar so far.
export interface BarPass {
  bar: number
  slips: number // spots that went wrong
  through: boolean // to its end
}

// `resting` are the bars with nothing to play in either hand: going past one
// counts as playing it.
export function barPasses(
  spots: readonly PieceSpot[],
  { position, played, slips, done }: FollowState,
  resting: readonly number[] = [],
): BarPass[] {
  const passes = new Map<number, BarPass>()
  const reached = spots[position]?.bar ?? Infinity
  spots.slice(0, position + 1).forEach(({ bar }, i) => {
    const wrong = (i === position ? slips : (played[i]?.slips ?? 0)) > 0
    const before = passes.get(bar)
    if (i === position && !wrong && before === undefined) return
    passes.set(bar, {
      bar,
      slips: (before?.slips ?? 0) + (wrong ? 1 : 0),
      through: bar < reached,
    })
  })
  if (position > 0) {
    for (const bar of resting) {
      if (bar < reached || done)
        passes.set(bar, { bar, slips: 0, through: true })
    }
  }
  return [...passes.values()]
}

// How a pass in time was played, beside what its follower knows.
export interface Playing {
  wrong: (spot: number) => boolean
  lastPlayed: number // the last spot whose time had come at the last key
  // Bars there is only a part of: a pickup, or where a loop is cut.
  partBars?: ReadonlySet<number>
}

// The bars that went by without a key since the last one, first to last. A part of
// a bar may be a single note, and missing that is no silence; but all of a pass is,
// whatever it has of its bars.
export function silentBars(
  spots: readonly PieceSpot[],
  { missed }: Pick<BeatState, 'missed'>,
  { wrong, lastPlayed, partBars }: Playing,
): number[] {
  const silent = new Map<number, boolean>()
  spots.forEach(({ bar }, i) =>
    silent.set(
      bar,
      (silent.get(bar) ?? true) && i > lastPlayed && missed.has(i) && !wrong(i),
    ),
  )
  const all = [...silent.values()].every(Boolean)
  return [...silent].flatMap(([bar, is]) =>
    is && (all || !partBars?.has(bar)) ? [bar] : [],
  )
}

// Whether a note of a pass in time went by unplayed, and counts. Who has stopped
// playing isn't missing anything: what went by since their last key counts once they
// play on, or at the end if no whole bar went by without them.
export function beatGone(
  spots: readonly PieceSpot[],
  follow: Pick<BeatState, 'missed'>,
  { over, ...playing }: Playing & { over: boolean },
): (spot: number) => boolean {
  const stopped = !over || silentBars(spots, follow, playing).length > 0
  return (i) => follow.missed.has(i) && (i <= playing.lastPlayed || !stopped)
}

// The same of a pass in time, where a note that goes by is a slip too.
export function beatPasses(
  spots: readonly PieceSpot[],
  follow: Pick<BeatState, 'hit' | 'missed' | 'entered'>,
  {
    over,
    resting = [],
    ...playing
  }: Playing & { over: boolean; resting?: readonly number[] },
): BarPass[] {
  const { hit, entered } = follow
  const { wrong, lastPlayed } = playing
  const stopped = !over || silentBars(spots, follow, playing).length > 0
  const isGone = beatGone(spots, follow, { ...playing, over })
  const passes = new Map<number, BarPass>()
  spots.forEach(({ bar }, i) => {
    const gone = isGone(i)
    const slipped = gone || wrong(i)
    const { slips = 0, through = true } = passes.get(bar) ?? {}
    passes.set(bar, {
      bar,
      slips: slips + (slipped ? 1 : 0),
      through: through && (hit.has(i) || gone),
    })
  })
  const reached = over ? Infinity : (spots[entered]?.bar ?? -Infinity)
  for (const bar of resting) {
    // Up to where the player still was.
    const within = bar <= (spots[lastPlayed]?.bar ?? -Infinity) || !stopped
    if (bar < reached && within)
      passes.set(bar, { bar, slips: 0, through: true })
  }
  return [...passes.values()].filter(
    ({ slips, through }) => slips > 0 || through,
  )
}

// The marks after a pass, from what they were when it began: worked out anew
// each time, since a slip can still turn out to belong to the bar before.
export function afterPass(
  before: readonly BarMark[],
  passes: readonly BarPass[],
): BarMark[] {
  const marks = new Map(before.map((mark) => [mark.bar, mark]))
  for (const { bar, slips, through } of passes) {
    const mark = marks.get(bar)
    if (slips > 0) {
      marks.set(bar, { bar, slips: (mark?.slips ?? 0) + slips, clean: 0 })
    } else if (through) {
      const clean = (mark?.clean ?? 0) + 1
      const cleared = !mark?.slips || clean >= CLEAN_PASSES
      marks.set(
        bar,
        cleared
          ? { bar, slips: 0, clean: 0 }
          : { bar, slips: mark.slips, clean },
      )
    }
  }
  return [...marks.values()].toSorted((a, b) => a.bar - b.bar)
}

export type BarState = 'new' | 'clean' | 'slipped'

export interface MapBar {
  state: BarState
  slips: number
}

// Every written bar, in order.
export function barMap(bars: number, marks: readonly BarMark[]): MapBar[] {
  const by = new Map(marks.map((mark) => [mark.bar, mark.slips]))
  return Array.from({ length: bars }, (_, bar) => {
    const slips = by.get(bar)
    if (slips === undefined) return { state: 'new', slips: 0 }
    return { state: slips > 0 ? 'slipped' : 'clean', slips }
  })
}

// The bars with the most slips that sit together, of those the hands in play
// have something in; null when none is marked.
export function worstBars(
  marks: readonly BarMark[],
  playable: (bar: number) => boolean = () => true,
): BarRange | null {
  const slips = new Map(
    marks
      .filter((mark) => mark.slips > 0 && playable(mark.bar))
      .map((mark) => [mark.bar, mark.slips]),
  )
  let worst: { bars: BarRange; slips: number } | null = null
  for (const from of [...slips.keys()].toSorted((a, b) => a - b)) {
    let sum = 0
    for (let to = from; to < from + SUGGESTED_BARS; to++) {
      const here = slips.get(to)
      if (here === undefined) break
      sum += here
      if (worst === null || sum > worst.slips) {
        worst = { bars: { from, to }, slips: sum }
      }
    }
  }
  return worst?.bars ?? null
}

export function hasSlips(
  marks: readonly BarMark[],
  bars: BarRange,
  playable: (bar: number) => boolean = () => true,
): boolean {
  return marks.some(
    ({ bar, slips }) => slips > 0 && inBars(bar, bars) && playable(bar),
  )
}
