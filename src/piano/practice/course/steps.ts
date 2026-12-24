import type { CourseChord } from './chords'
import type { Verdict } from './judge'
import type { PitchClass } from '../../theory'
import { getRhythm, hasRightHand, type RhythmId } from './patterns'
import { BarRun, layLoop, type LaidBar, type Part } from './run'
import { startTempo, TARGET_TEMPO, TEMPO_STEP } from './tempos'

// Learning a rhythm hand by hand while the music never stops (PIANO.md §6.11).
// Every change is settled one bar ahead: the bar being played is judged as it
// began, the screen says what is coming, and nothing drops out from under the
// player.

export const LISTEN_BARS = 2
export const CLEAN_FOR_BOTH = 2
export const BAD_FOR_HELP = 2
export const CLEAN_FOR_TEMPO = 3
export const CLEAN_FOR_DONE = 4
// How far below the tempo last reached a rhythm starts the next time.
export const WARM_UP = 10

export interface HandStep {
  part: Part
  beatsPerMinute: number
  changing: boolean // the chords change
}

export interface LoopState extends HandStep {
  clean: number // in a row
  bad: number
  helpedAt: number // the tempo the app last took the left hand back at, 0 for none
  done: boolean
}

// What a bar's verdict leads to. `own` is false for a bar that began before the
// last change: it says nothing about this step.
export function afterBar(
  state: LoopState,
  verdict: Verdict,
  { part, own }: { part: Part; own: boolean },
  {
    slowest,
    target,
    cycle,
  }: { slowest: number; target: number; cycle: number },
): LoopState {
  const fresh = { ...state, clean: 0, bad: 0 }
  // Both hands before being asked: on to them.
  if (part !== 'both' && state.part === 'right' && verdict.asks) {
    if (verdict.both) return { ...fresh, part: 'both' }
  }
  // A bar left to a tune has only a wrong key to count.
  if (!own || (!verdict.asks && verdict.both)) return state
  const good = state.part === 'both' ? verdict.both : verdict.right
  const clean = good ? state.clean + 1 : 0
  const bad = good ? 0 : state.bad + 1
  const next = { ...state, clean, bad }
  const tempo = state.beatsPerMinute
  const slower = Math.max(slowest, tempo - TEMPO_STEP)

  if (state.part === 'right') {
    if (clean >= CLEAN_FOR_BOTH) return { ...fresh, part: 'both' }
    if (bad < BAD_FOR_HELP) return next
    return { ...fresh, beatsPerMinute: slower }
  }
  if (bad >= BAD_FOR_HELP) {
    // A second time at one tempo, and the tempo is what is wrong.
    const beatsPerMinute = state.helpedAt === tempo ? slower : tempo
    return { ...fresh, part: 'right', beatsPerMinute, helpedAt: tempo }
  }
  if (clean >= CLEAN_FOR_TEMPO && tempo < target) {
    const faster = Math.min(target, tempo + TEMPO_STEP)
    return { ...fresh, beatsPerMinute: faster }
  }
  if (clean >= CLEAN_FOR_TEMPO && !state.changing) {
    return { ...fresh, changing: true }
  }
  return { ...next, done: clean >= cleanNeeded(state, { target, cycle }) }
}

// How many clean bars in a row the step takes. To end, a run through the whole
// round with both hands: bars that went by with the right hand alone, or before
// a slip, have not had every chord with the left.
export function cleanNeeded(
  state: LoopState,
  { target, cycle }: { target: number; cycle: number },
): number {
  if (state.part === 'right') return CLEAN_FOR_BOTH
  return state.changing && state.beatsPerMinute >= target
    ? Math.max(CLEAN_FOR_DONE, cycle)
    : CLEAN_FOR_TEMPO
}

export interface LessonLoop {
  rhythm: RhythmId
  first: CourseChord | null // held until the rhythm is up to speed
  chords: readonly CourseChord[] // then these
  from: number // beats a minute
  target: number
  tune?: ReadonlySet<PitchClass> // what a free hand may play
}

// New chords go into a rhythm already known, at its first tempo: one new thing
// at a time.
export function chordLoop(
  rhythm: RhythmId,
  chords: readonly CourseChord[],
): LessonLoop {
  const tempo = startTempo(rhythm)
  return { rhythm, first: null, chords, from: tempo, target: tempo }
}

export function rhythmLoop(
  rhythm: RhythmId,
  chords: readonly [CourseChord, ...CourseChord[]],
  reached: number | null,
): LessonLoop {
  const slowest = startTempo(rhythm)
  const target = TARGET_TEMPO[rhythm]
  const from = Math.max(slowest, (reached ?? slowest) - WARM_UP)
  return { rhythm, first: chords[0], chords, from, target }
}

export class HandByHand {
  readonly run: BarRun
  private current: LoopState
  private readonly loop: LessonLoop
  private readonly held: readonly LaidBar[]
  private readonly changing: readonly LaidBar[]
  private readonly cycle: number // bars that ask for keys in a round
  private turn = 0
  // The change each bar began under, by the bar's index.
  private readonly eras: number[] = []
  private era = 0
  private last: { verdict: Verdict; part: Part } | null = null

  constructor(loop: LessonLoop, startAt: number) {
    const rhythm = getRhythm(loop.rhythm)
    this.loop = loop
    this.held =
      loop.first === null ? [] : layLoop(rhythm, [loop.first], loop.tune)
    this.changing = layLoop(rhythm, loop.chords, loop.tune)
    this.cycle = this.changing.filter(asksFor).length
    this.run = new BarRun(startAt)
    this.current = {
      // With nothing for the right hand there is no step for it alone.
      part: hasRightHand(rhythm) ? 'right' : 'both',
      beatsPerMinute: loop.from,
      changing: loop.first === null,
      clean: 0,
      bad: 0,
      helpedAt: 0,
      done: false,
    }
    for (let i = 0; i < LISTEN_BARS; i++) this.addBar('none')
    this.era = 1
  }

  // What the next bar to be added is played as.
  get state(): LoopState {
    return this.current
  }

  // How many clean bars in a row the step takes.
  get needed(): number {
    const { target } = this.loop
    return cleanNeeded(this.current, { target, cycle: this.cycle })
  }

  // The last bar that is over, and what the player had in it.
  get lastBar(): { verdict: Verdict; part: Part } | null {
    return this.last
  }

  // Over once the bars already begun have been played out.
  isOver(now: number): boolean {
    return this.current.done && now >= this.run.endsAt
  }

  advance(now: number): void {
    for (const verdict of this.run.verdicts(now)) {
      const part = this.run.bars[verdict.bar]?.part ?? 'none'
      this.last = { verdict, part }
      if (this.current.done) continue
      const was = this.current
      this.current = afterBar(
        was,
        verdict,
        { part, own: this.eras[verdict.bar] === this.era },
        {
          slowest: startTempo(this.loop.rhythm),
          target: this.loop.target,
          cycle: this.cycle,
        },
      )
      if (changed(was, this.current)) this.era++
      if (was.changing !== this.current.changing) this.turn = 0
      if (!this.current.done) this.addBar(this.current.part)
    }
  }

  private addBar(part: Part): void {
    const { changing, beatsPerMinute } = this.current
    const loop = changing ? this.changing : this.held
    const laid = loop[this.turn % loop.length]
    if (laid === undefined) return
    const { meter } = getRhythm(this.loop.rhythm)
    this.run.add({ ...laid, meter, beatsPerMinute, part })
    this.eras.push(this.era)
    this.turn++
  }
}

const asksFor = ({ notes }: LaidBar) => notes.some((note) => !note.optional)

const changed = (a: HandStep, b: HandStep) =>
  a.part !== b.part ||
  a.beatsPerMinute !== b.beatsPerMinute ||
  a.changing !== b.changing
