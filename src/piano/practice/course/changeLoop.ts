import type { PitchClass } from '../../theory'
import type { CourseChord } from './chords'
import type { Verdict } from './judge'
import { getRhythm, type RhythmId } from './patterns'
import { BarRun, layLoop, pickup, type LaidBar } from './run'
import { startTempo, TEMPO_STEP } from './tempos'

// Two chords round and round, for the change that held a play back (PIANO.md
// §6.11), until it is clean a few times running. Like a lesson it never stops,
// and what comes of a bar is settled one bar ahead.

export const CLEAN_PASSES = 3
// This many bad ones in a row, and it goes slower.
export const BAD_PASSES = 2

export class ChangeLoop {
  readonly run: BarRun
  clean = 0 // passes in a row
  // The last bar that is over.
  lastBar: Verdict | null = null
  private readonly rhythm: RhythmId
  private readonly laid: readonly LaidBar[]
  private tempo: number
  private bad = 0
  private passIsClean = true
  private turn = 0

  constructor(
    rhythm: RhythmId,
    chords: readonly [CourseChord, CourseChord],
    beatsPerMinute: number,
    startAt: number,
    tuneNotes?: ReadonlySet<PitchClass>,
  ) {
    this.rhythm = rhythm
    this.tempo = beatsPerMinute
    this.laid = layLoop(getRhythm(rhythm), chords, tuneNotes)
    this.run = new BarRun(startAt)
    const { meter } = getRhythm(rhythm)
    // What leads into the first bar costs nothing here either.
    this.run.add({
      meter,
      beatsPerMinute,
      part: 'both',
      chords: [],
      notes: pickup(getRhythm(rhythm), [[chords[0]]]),
    })
    this.addBar()
  }

  advance(now: number): void {
    for (const verdict of this.run.verdicts(now)) {
      if (verdict.bar > 0) this.judge(verdict)
      if (this.clean < CLEAN_PASSES) this.addBar()
    }
  }

  // Over once the bar already begun has been played out.
  isOver(now: number): boolean {
    return this.clean >= CLEAN_PASSES && now >= this.run.endsAt
  }

  private judge(verdict: Verdict): void {
    if (this.clean >= CLEAN_PASSES) return
    this.lastBar = verdict
    // Also a wrong key in a bar left to a tune.
    if (!verdict.both) {
      this.passIsClean = false
      this.clean = 0
    }
    if (verdict.bar % this.laid.length !== 0) return
    if (this.passIsClean) {
      this.clean++
      this.bad = 0
    } else if (++this.bad >= BAD_PASSES) {
      this.bad = 0
      this.tempo = Math.max(startTempo(this.rhythm), this.tempo - TEMPO_STEP)
    }
    this.passIsClean = true
  }

  private addBar(): void {
    const laid = this.laid[this.turn++ % this.laid.length]
    if (laid === undefined) return
    const { meter } = getRhythm(this.rhythm)
    this.run.add({ ...laid, meter, beatsPerMinute: this.tempo, part: 'both' })
  }
}
