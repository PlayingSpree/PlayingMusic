import type { Hand, Meter, NamedChord, PitchClass } from '../../theory'
import type { CourseChord } from './chords'
import { notesToPlay } from './hands'
import { CourseJudge, type MomentMark, type Verdict } from './judge'
import { layOut, sameChord, type LaidNote } from './layOut'
import type { Rhythm } from './patterns'
import { countsPerBeat, msPerCount } from './tempos'

// Bars one after another without a gap: when each count falls, what the app
// plays in them, and how the player's part is judged. It only knows a clock's
// readings, so the sound and the judging can't drift apart, and it is told each
// new bar well before the last one ends.

// What the player plays. The app plays the rest.
export type Part = 'none' | 'right' | 'both'

export interface RunBar {
  meter: Meter
  beatsPerMinute: number
  part: Part
  chords: readonly CourseChord[]
  notes: readonly LaidNote[] // `at` in counts from the bar's start; none counts in
  freeFrom?: number
  freeNotes?: ReadonlySet<PitchClass>
}

export type RunSound =
  | { kind: 'click'; at: number; accented: boolean }
  | {
      kind: 'note'
      at: number
      midi: number
      lengthMs: number
      tune?: true // the song's, not one of the hands'
    }

export interface PlacedBar extends RunBar {
  index: number
  at: number
  countMs: number
}

// Let go a little before the hand's next note, so that a repeated one is heard
// as two, and never held for longer than two beats.
const HELD_SHARE = 0.92
const HELD_BEATS = 2

export class BarRun {
  readonly bars: PlacedBar[] = []
  private readonly judge = new CourseJudge()
  private sounds: RunSound[] = []
  private end: number

  constructor(startAt: number) {
    this.end = startAt
  }

  add(bar: RunBar): void {
    const countMs = msPerCount(bar.meter, bar.beatsPerMinute)
    const placed = { ...bar, index: this.bars.length, at: this.end, countMs }
    this.bars.push(placed)
    this.end += bar.meter.counts * countMs
    this.judge.add({
      at: placed.at,
      countMs,
      counts: bar.meter.counts,
      notes: bar.notes,
      ...(bar.freeFrom !== undefined && { freeFrom: bar.freeFrom }),
      ...(bar.freeNotes && { freeNotes: bar.freeNotes }),
    })
    this.addSounds([...clicks(placed), ...ownNotes(placed)])
  }

  addSounds(sounds: readonly RunSound[]): void {
    this.sounds.push(...sounds)
    this.sounds.sort((a, b) => a.at - b.at)
  }

  press(note: number, at: number): void {
    this.judge.press(note, at)
  }

  // The sounds that start before `until`, each given once.
  soundsUntil(until: number): RunSound[] {
    const later = this.sounds.findIndex(({ at }) => at >= until)
    return this.sounds.splice(0, later < 0 ? this.sounds.length : later)
  }

  verdicts(now: number): Verdict[] {
    return this.judge.advance(now)
  }

  get endsAt(): number {
    return this.end
  }

  // Goes up with every change in the marks.
  get version(): number {
    return this.judge.version
  }

  marks(bar: number): MomentMark[] {
    return this.judge.marks(bar)
  }

  strays(bar: number) {
    return this.judge.strays(bar)
  }

  // The bar and the count (from 0) that sound now; null before the first.
  positionAt(now: number): { bar: PlacedBar; count: number } | null {
    const bar = this.bars.findLast(({ at }) => at <= now)
    if (bar === undefined) return null
    const count = Math.floor((now - bar.at) / bar.countMs)
    return { bar, count: Math.min(count, bar.meter.counts - 1) }
  }
}

function clicks({ at, countMs, meter }: PlacedBar): RunSound[] {
  // Counted out in 6/8 and 12/8 too, where a beat alone is too long to feel.
  const strong = meter.unit === 8 ? countsPerBeat(meter) : meter.counts
  return Array.from({ length: meter.counts }, (_, count) => ({
    kind: 'click',
    at: at + count * countMs,
    accented: count % strong === 0,
  }))
}

function ownNotes(bar: PlacedBar): RunSound[] {
  const { at, countMs, meter, part, notes } = bar
  const longest = HELD_BEATS * countsPerBeat(meter)
  const mine: Record<Part, readonly Hand[]> = {
    none: ['rh', 'lh'],
    right: ['lh'],
    both: [],
  }
  return notes
    .filter((note) => mine[part].includes(note.hand))
    .flatMap((note) => {
      const next = notes.find((n) => n.hand === note.hand && n.at > note.at)
      const until = Math.min(next?.at ?? meter.counts, note.at + longest)
      return notesToPlay(note).map((midi) => ({
        kind: 'note' as const,
        at: at + note.at * countMs,
        midi,
        lengthMs: (until - note.at) * countMs * HELD_SHARE,
      }))
    })
}

export type LaidBar = Pick<
  RunBar,
  'chords' | 'notes' | 'freeFrom' | 'freeNotes'
>

function cut(
  rhythm: Rhythm,
  bars: readonly (readonly NamedChord[])[],
  tune?: ReadonlySet<PitchClass>,
): LaidBar[] {
  const { counts } = rhythm.meter
  // How far into the pattern each bar is: a new chord starts it over.
  let turn = 0
  const turns = bars.map((bar, i) => {
    const before = bars[i - 1]?.at(-1)
    const goesOn = before && bar[0] && sameChord(before, bar[0])
    turn = goesOn ? (turn + 1) % rhythm.bars : 0
    return turn
  })
  const { free } = rhythm
  const freeIn = (i: number) =>
    free && {
      freeFrom: Math.max(0, free.from - (turns[i] ?? 0) * counts),
      ...(free.tones === 'key' && tune && { freeNotes: tune }),
    }
  // A chord struck once is struck again in every bar, or a long one would leave
  // bars with nothing to play.
  const laid = rhythm.once
    ? bars.flatMap((bar, i) =>
        layOut(rhythm, [bar]).map((note) => ({
          ...note,
          at: note.at + i * counts,
        })),
      )
    : layOut(rhythm, bars)
  return bars.map((chords, i) => ({
    chords,
    notes: laid
      .filter(({ at }) => at >= i * counts && at < (i + 1) * counts)
      .map((note) => ({ ...note, at: note.at - i * counts })),
    ...freeIn(i),
  }))
}

// `tune` is the notes a melody may use, for a rhythm that leaves a hand to one.
export function layBars(
  rhythm: Rhythm,
  bars: readonly (readonly CourseChord[])[],
  tune?: ReadonlySet<PitchClass>,
): LaidBar[] {
  return cut(rhythm, bars, tune)
}

// What comes before the first bar and leads into it, in counts of the bar there.
export function pickup(
  rhythm: Rhythm,
  bars: readonly (readonly CourseChord[])[],
): LaidNote[] {
  return layOut(rhythm, bars)
    .filter(({ at }) => at < 0)
    .map((note) => ({ ...note, at: note.at + rhythm.meter.counts }))
}

// These chords round and round, each for as long as the rhythm needs to be heard
// whole. Laid three times for the middle one, whose first bar follows from the
// last and whose last leads into the first.
export function layLoop(
  rhythm: Rhythm,
  chords: readonly CourseChord[],
  tune?: ReadonlySet<PitchClass>,
): LaidBar[] {
  const bars = chords.flatMap((chord) =>
    Array.from({ length: rhythm.bars }, () => [chord]),
  )
  const { length } = bars
  return cut(rhythm, [...bars, ...bars, ...bars], tune).slice(
    length,
    2 * length,
  )
}
