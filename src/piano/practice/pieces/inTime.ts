// A piece to a beat that doesn't wait (PIANO.md §6.9): when everything in the
// bars being practiced comes, at the player's speed. The follower of ../beat
// knows only this list. Pure.

import type { PlayedNote } from '../../../shared/audio/notePlayer'
import type { BeatState, TimedNotes } from '../beat'
import { LEAST_REACH_MS, ON_BEAT_MS, ROLL_MS } from '../tolerances'
import type { BarRange } from './choices'
import { holdsIn } from './holds'
import { endOf, startOf } from './loop'
import { silentBars, type Playing } from './marks'
import {
  barBeats,
  barLength,
  betweenPasses,
  countIn,
  upbeat,
  type Beat,
  type Click,
} from './meter'
import { atSpeed, pieceClock, pieceSound, wholeNoteMs } from './sound'
import { spotKeys, type PieceSpot } from './spots'
import type { WrittenBar, WrittenNote } from './written'

export interface TimedClick {
  atMs: number
  click: Click
  count: number
}

// Where the beat stops for a fermata until the player goes on.
export interface TimedHold {
  spot: number // with what
  atMs: number // its moment, where the clock stands still
  fromMs: number // from when on it may come: the last note before it
}

const SAME = 1e-6

// All of it in ms from where it starts, so the count-in is negative.
export interface TimedPiece {
  spots: readonly TimedNotes[]
  // Every beat ahead of it: the bar counted in, and those that a loop is short of
  // whole bars.
  countIn: readonly TimedClick[]
  countsIn: boolean // there is a bar counted in
  leadMs: number // from the end of the pass before, or from the key that starts it
  clicks: readonly TimedClick[]
  sound: readonly PlayedNote[] // the app's part
  holds: readonly TimedHold[]
  barEnds: ReadonlyMap<number, number>
  partBars: ReadonlySet<number> // those it has only a part of
  endMs: number
  // From when on a key is one of the next pass, if that follows without a
  // count-in: its first note may come a little early.
  overMs: number
}

// What a loop without a count-in goes back to.
export interface LoopStart {
  from: number // its first bar, whichever this pass began in
  start?: number // and how far into it
  spots: readonly PieceSpot[] // of the whole loop
}

// The first bar that has gone by, to its end, without a key since the last one:
// the player has stopped. Null while they haven't.
export function stalledBar(
  spots: readonly PieceSpot[],
  { barEnds, overMs }: Pick<TimedPiece, 'barEnds' | 'overMs'>,
  follow: Pick<BeatState, 'missed'>,
  playing: Playing & { pressedAt: number },
  atMs: number,
): number | null {
  if (follow.missed.size === 0) return null
  // A key ahead of a bar's first note may have been a wrong one for the bar before,
  // but whoever pressed it is there.
  const bar = silentBars(spots, follow, playing).find(
    (each) => playing.pressedAt < (barEnds.get(each - 1) ?? 0),
  )
  if (bar === undefined) return null
  // The last one is over with the pass, which may be a little before its end.
  return atMs >= Math.min(barEnds.get(bar) ?? Infinity, overMs) ? bar : null
}

// What comes ahead of a pass: at the tempo it goes on in, whatever the one before
// has.
function timeLead(
  bars: readonly WrittenBar[],
  range: BarRange,
  speed: number,
  { countsIn, follows }: { countsIn: boolean; follows: boolean },
): Pick<TimedPiece, 'countIn' | 'countsIn' | 'leadMs'> {
  const start = startOf(bars, range)
  const whole = wholeNoteMs(bars, start) / speed
  const counted = (): { length: number; beats: Beat[] } => {
    const beats = countsIn ? countIn(bars, range.from, range.start) : []
    return { length: start - (beats[0]?.at ?? start), beats }
  }
  const { length, beats } = follows
    ? betweenPasses(bars, range, countsIn)
    : counted()
  return {
    countsIn,
    leadMs: length * whole,
    countIn: beats.map(({ at, click, count }) => ({
      atMs: (at - start) * whole,
      click,
      count,
    })),
  }
}

export function timePiece({
  spots,
  app,
  bars,
  range,
  speed,
  around = null,
  countsIn = true,
  follows = false,
}: {
  spots: readonly PieceSpot[]
  app: readonly WrittenNote[]
  bars: readonly WrittenBar[]
  range: BarRange
  speed: number // 1 is as written
  around?: LoopStart | null
  countsIn?: boolean
  follows?: boolean // it comes after another pass of the same loop
}): TimedPiece {
  const clock = pieceClock(bars)
  const start = startOf(bars, range)
  const end = endOf(bars, range)
  const holds = holdsIn(
    bars,
    { start, end },
    [
      ...spots.map(({ at }) => at),
      ...app.filter(({ kind }) => kind === 'note').map(({ at }) => at),
    ],
    spots.map(({ at }) => at),
  )
  const held = pieceClock(bars, holds)
  const ms = (at: number) => (held(at) - held(start)) / speed
  // No beat goes through a hold. Where it waits, the player's note is the next one.
  const isHeld = (at: number) =>
    holds.some(({ from, at: over, next, waits }) =>
      waits && next !== null
        ? at > from + SAME && at < next + SAME
        : at > from + SAME && at < over - SAME,
    )
  const inBars = Array.from(
    { length: range.to - range.from + 1 },
    (_, i) => range.from + i,
  )
  const moments = spots.map(({ at }) => ms(at))
  const endMs = ms(end)
  // The last note of a loop and its first are neighbors, as any two are.
  const [first, second] = around?.spots ?? []
  const last = around?.spots.at(-1)
  const loop: BarRange = {
    ...{ from: around?.from ?? range.from, start: around?.start },
    ...{ to: range.to, end: range.end },
  }
  const next = { countsIn: false, follows: true }
  const gapMs = around ? timeLead(bars, loop, speed, next).leadMs : 0
  const again = (at: number) =>
    endMs + gapMs + (clock(at) - clock(startOf(bars, loop))) / speed
  const nextMs = first && again(first.at)
  const lastMs = last && ms(last.at)
  const reach = (atMs: number, before = -Infinity, after = Infinity) => {
    const gap = Math.min(atMs - before, after - atMs)
    return Math.min(ON_BEAT_MS, Math.max(LEAST_REACH_MS, gap / 2))
  }
  const overMs =
    nextMs === undefined
      ? endMs
      : Math.min(
          endMs,
          nextMs - reach(nextMs, lastMs, second && again(second.at)),
        )
  return {
    spots: spots.map((spot, i): TimedNotes => {
      const atMs = moments[i] ?? 0
      const after = moments[i + 1]
      // Counted in, the first note has no neighbor before it.
      const goesAround = range.from === around?.from && !countsIn
      const before =
        i === 0 && goesAround && lastMs !== undefined
          ? lastMs - endMs - gapMs
          : moments[i - 1]
      return {
        atMs,
        notes: spotKeys(spot),
        reachMs: reach(atMs, before, after ?? nextMs),
        free: spot.free,
        // Over by the next spot: by then the hand is somewhere else.
        ...(spot.rolled && {
          rollEndsMs: Math.min(atMs + ROLL_MS, after ?? overMs),
        }),
      }
    }),
    ...timeLead(bars, range, speed, { countsIn, follows }),
    holds: holds.flatMap(({ from, next, waits }) =>
      waits && next !== null
        ? {
            spot: spots.findIndex(({ at }) => at > next - SAME),
            atMs: ms(next),
            fromMs: ms(from),
          }
        : [],
    ),
    barEnds: new Map(
      inBars.map((bar) => [
        bar,
        bar === range.to
          ? endMs
          : ms((bars[bar]?.at ?? 0) + barLength(bars, bar)),
      ]),
    ),
    partBars: new Set([
      ...(range.start !== undefined || upbeat(bars, range.from) > 0
        ? [range.from]
        : []),
      ...(range.end !== undefined ? [range.to] : []),
    ]),
    clicks: inBars
      .flatMap((bar) => barBeats(bars, bar))
      .filter(({ at }) => at > start - SAME && at < end - SAME)
      .filter(({ at }) => !isHeld(at))
      .map(({ at, click, count }) => ({ atMs: ms(at), click, count })),
    sound: atSpeed(pieceSound(app, bars, start, holds), speed).map((note) => ({
      ...note,
      durationMs: Math.min(note.durationMs, endMs - note.atMs),
    })),
    endMs,
    overMs,
  }
}
