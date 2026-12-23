import type { CourseChord } from './chords'
import type { Slip } from './judge'
import { sameChord, type LaidNote } from './layOut'
import type { LaidBar } from './run'

// The change of chords that held a play back (PIANO.md §6.11): of every change
// from one chord to another, the one landed worst.

type SlipKind = Slip['kind']

export interface HeldBack {
  from: CourseChord
  to: CourseChord
  // What went wrong with it; null when it wasn't the same each time.
  kind: SlipKind | null
  slips: number
  times: number // it came up
}

// What says most about a landing where the hands differ.
const WORST_FIRST: readonly SlipKind[] = [
  'missed',
  'shape',
  'wrong',
  'late',
  'early',
  'extra',
]

// How the chord from count `start` on was landed: each hand's first note of it,
// and any wrong key that is nearer to one of those than to what comes after. A
// note that leads into it comes before `start`, while the last chord goes on.
function landing(
  notes: readonly LaidNote[],
  slips: readonly Slip[],
  chord: CourseChord,
  { before, start, end }: { before: number; start: number; end: number },
): SlipKind | null {
  const first = (hand: 'rh' | 'lh') =>
    notes.find(
      (n) =>
        n.hand === hand &&
        !n.optional &&
        n.at >= before &&
        n.at < end &&
        sameChord(n.chord, chord),
    )?.at
  const at = { rh: first('rh'), lh: first('lh') }
  const nearest = (count: number) =>
    notes
      .map((note) => note.at)
      .reduce((a, b) => (Math.abs(b - count) <= Math.abs(a - count) ? b : a))
  const own = slips.filter(({ hand, count }) => {
    if (hand !== null) return count === at[hand]
    if (count < before || count >= end || notes.length === 0) return false
    const near = nearest(count)
    return (count >= start || near < start) && [at.rh, at.lh].includes(near)
  })
  return WORST_FIRST.find((kind) => own.some((s) => s.kind === kind)) ?? null
}

export function heldBack(
  counts: number, // in a bar
  bars: readonly LaidBar[],
  slips: readonly (readonly Slip[])[], // per bar
): HeldBack | null {
  const changes: {
    from: CourseChord
    to: CourseChord
    kinds: (SlipKind | null)[]
  }[] = []
  // Everything counted from the first bar.
  const notes = bars.flatMap((bar, b) =>
    bar.notes.map((note) => ({ ...note, at: b * counts + note.at })),
  )
  const all = slips.flatMap((own, b) =>
    own.map((slip) => ({ ...slip, count: b * counts + slip.count })),
  )
  let from: CourseChord | null = null
  let before = 0
  bars.forEach((bar, b) => {
    const width = counts / bar.chords.length
    bar.chords.forEach((to, i) => {
      const start = b * counts + i * width
      if (from !== null && !sameChord(from, to)) {
        const was = from
        let change = changes.find(
          (c) => sameChord(c.from, was) && sameChord(c.to, to),
        )
        if (change === undefined) {
          change = { from: was, to, kinds: [] }
          changes.push(change)
        }
        const span = { before, start, end: start + width }
        change.kinds.push(landing(notes, all, to, span))
      }
      from = to
      before = start
    })
  })
  const [worst] = changes
    .map(({ kinds, ...pair }) => {
      const slipped = kinds.filter((kind) => kind !== null)
      const [kind = null] = slipped
      return {
        ...pair,
        kind: slipped.every((k) => k === kind) ? kind : null,
        slips: slipped.length,
        times: kinds.length,
      }
    })
    .filter(({ slips }) => slips > 0)
    .sort((a, b) => b.slips - a.slips || a.times - b.times)
  return worst ?? null
}
