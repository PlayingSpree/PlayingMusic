// A piece to a beat that doesn't wait (PIANO.md §6.9): when everything in the
// bars being practiced comes, at the player's speed. The follower of ../beat
// knows only this list. Pure.

import type { PlayedNote } from '../../../shared/audio/notePlayer'
import type { BeatState, TimedNotes } from '../beat'
import { LEAST_REACH_MS, ON_BEAT_MS, ROLL_MS } from '../tolerances'
import type { BarRange } from './choices'
import { silentBars, type Playing } from './marks'
import { barBeats, barLength, countIn, type Click } from './meter'
import { atSpeed, pieceClock, pieceSound, wholeNoteMs } from './sound'
import { spotKeys, type PieceSpot } from './spots'
import type { WrittenBar, WrittenNote } from './written'

export interface TimedClick {
  atMs: number
  click: Click
  count: number
}

// All of it in ms from the start of the first bar, so the count-in is negative.
export interface TimedPiece {
  spots: readonly TimedNotes[]
  countIn: readonly TimedClick[]
  clicks: readonly TimedClick[]
  sound: readonly PlayedNote[] // the app's part
  barEnds: ReadonlyMap<number, number>
  endMs: number
  // From when on a key is one of the next pass, if that follows without a
  // count-in: its first note may come a little early.
  overMs: number
}

// What a loop without a count-in goes back to.
export interface LoopStart {
  from: number // its first bar, whichever this pass began in
  spots: readonly PieceSpot[] // of the whole loop
}

// The first bar that has gone by, to its end, without a key since the last one:
// the player has stopped. Null while they haven't.
export function stalledBar(
  spots: readonly PieceSpot[],
  { barEnds }: Pick<TimedPiece, 'barEnds'>,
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
  return bar !== undefined && atMs >= (barEnds.get(bar) ?? Infinity)
    ? bar
    : null
}

// The count-in to a bar, at the tempo it goes on in, whatever the one before has.
export function timeCountIn(
  bars: readonly WrittenBar[],
  bar: number,
  speed: number,
): TimedClick[] {
  const start = bars[bar]?.at ?? 0
  const whole = wholeNoteMs(bars, start) / speed
  return countIn(bars, bar).map(({ at, click, count }) => ({
    atMs: (at - start) * whole,
    click,
    count,
  }))
}

export function timePiece({
  spots,
  app,
  bars,
  range,
  speed,
  around = null,
}: {
  spots: readonly PieceSpot[]
  app: readonly WrittenNote[]
  bars: readonly WrittenBar[]
  range: BarRange
  speed: number // 1 is as written
  around?: LoopStart | null
}): TimedPiece {
  const clock = pieceClock(bars)
  const start = bars[range.from]?.at ?? 0
  const end = (bars[range.to]?.at ?? 0) + barLength(bars, range.to)
  const ms = (at: number) => (clock(at) - clock(start)) / speed
  const inBars = Array.from(
    { length: range.to - range.from + 1 },
    (_, i) => range.from + i,
  )
  const moments = spots.map(({ at }) => ms(at))
  const endMs = ms(end)
  // The last note of a loop and its first are neighbors, as any two are.
  const [first, second] = around?.spots ?? []
  const last = around?.spots.at(-1)
  const again = (at: number) =>
    endMs + (clock(at) - clock(bars[around?.from ?? 0]?.at ?? 0)) / speed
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
      const before =
        i === 0 && range.from === around?.from && lastMs !== undefined
          ? lastMs - endMs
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
    countIn: timeCountIn(bars, range.from, speed),
    barEnds: new Map(
      inBars.map((bar) => [
        bar,
        ms((bars[bar]?.at ?? 0) + barLength(bars, bar)),
      ]),
    ),
    clicks: inBars
      .flatMap((bar) => barBeats(bars, bar))
      .map(({ at, click, count }) => ({ atMs: ms(at), click, count })),
    sound: atSpeed(pieceSound(app, bars, start), speed).map((note) => ({
      ...note,
      durationMs: Math.min(note.durationMs, endMs - note.atMs),
    })),
    endMs,
    overMs,
  }
}
