import type { CourseChord } from './chords'
import { getRhythm, type RhythmId } from './patterns'
import { BarRun, layBars } from './run'
import { startTempo, TARGET_TEMPO, TEMPO_STEP } from './tempos'

// Play: a whole progression in a rhythm, counted in once and then never
// stopping (PIANO.md §6.11). A slipped bar costs that bar alone.

export const CLEAN_SHARE = 0.9
// Fewer clean bars than this, and the next one is slower.
export const SHAKY_SHARE = 0.5

export interface PlayScore {
  clean: number
  bars: number // that had something to play
  beatsPerMinute: number
}

export const isClean = ({ clean, bars }: PlayScore): boolean =>
  bars > 0 && clean >= CLEAN_SHARE * bars

// Whether it counts toward solid.
export const isUpToSpeed = (score: PlayScore, rhythm: RhythmId): boolean =>
  isClean(score) && score.beatsPerMinute >= TARGET_TEMPO[rhythm]

// The tempo to play it at next: up after a clean one, down after a shaky one.
export function nextTempo(score: PlayScore, rhythm: RhythmId): number {
  const { clean, bars, beatsPerMinute } = score
  if (isClean(score)) {
    return Math.min(TARGET_TEMPO[rhythm], beatsPerMinute + TEMPO_STEP)
  }
  return clean < SHAKY_SHARE * bars
    ? Math.max(startTempo(rhythm), beatsPerMinute - TEMPO_STEP)
    : beatsPerMinute
}

export class PlayThrough {
  readonly run: BarRun
  // Per bar of the chart; null until it is over, or with nothing to play in it.
  readonly results: (boolean | null)[]
  private readonly beatsPerMinute: number
  private judged = 0

  constructor(
    rhythmId: RhythmId,
    bars: readonly (readonly CourseChord[])[],
    beatsPerMinute: number,
    startAt: number,
  ) {
    const rhythm = getRhythm(rhythmId)
    const { meter } = rhythm
    this.beatsPerMinute = beatsPerMinute
    this.results = bars.map(() => null)
    this.run = new BarRun(startAt)
    this.run.add({ meter, beatsPerMinute, part: 'none', chords: [], notes: [] })
    for (const laid of layBars(rhythm, bars)) {
      this.run.add({ ...laid, meter, beatsPerMinute, part: 'both' })
    }
  }

  advance(now: number): void {
    for (const { bar, asks, both } of this.run.verdicts(now)) {
      this.judged++
      if (bar > 0 && asks) this.results[bar - 1] = both
    }
  }

  get isOver(): boolean {
    return this.judged === this.run.bars.length
  }

  get score(): PlayScore {
    const played = this.results.filter((clean) => clean !== null)
    return {
      clean: played.filter(Boolean).length,
      bars: played.length,
      beatsPerMinute: this.beatsPerMinute,
    }
  }
}
