import { describe, expect, it } from 'vitest'
import { parseBars, progressionInKey, tuneNotes } from '../../theory'
import {
  isClean,
  isUpToSpeed,
  nextTempo,
  PlayThrough,
  type PlayScore,
} from './playThrough'
import { FIRST_CHORDS, PLAY_BARS } from './sitting'
import { keysFor, pressAll } from './testing'

const bars = Array.from({ length: PLAY_BARS }, (_, i) => {
  const chord = FIRST_CHORDS[i % 4]
  return chord ? [chord] : []
})

// Plays all but some bars, and one of them badly.
function playAll(skip: readonly number[] = [], late: readonly number[] = []) {
  const play = new PlayThrough('straight-beat', bars, 90, 0)
  const keys = play.run.bars
    .filter(({ index }) => !skip.includes(index - 1))
    .flatMap((bar) =>
      keysFor(bar, late.includes(bar.index - 1) ? { off: 280 } : {}),
    )
  pressAll(play.run, keys)
  play.advance(1e6)
  return play
}

describe('a whole play', () => {
  it('counts one bar in, with nothing to play in it', () => {
    const play = playAll()
    expect(play.run.bars).toHaveLength(17)
    expect(play.run.bars[0]?.notes).toEqual([])
    expect(play.run.soundsUntil(1).map(({ kind }) => kind)).toEqual(['click'])
    expect(play.isOver).toBe(true)
    expect(play.score).toEqual({ clean: 16, bars: 16, beatsPerMinute: 90 })
  })

  it('has what leads into the first bar in the count, at no cost', () => {
    const [G] = progressionInKey({ bars: parseBars('I'), mode: 'major' }, 7)
    if (!G) throw new Error()
    const play = new PlayThrough('blues-brothers', [G, G, G, G], 112, 0)
    const [count, ...rest] = play.run.bars
    expect(count?.notes.map(({ at, hand }) => `${hand} ${at}`)).toEqual([
      'lh 3.5',
    ])
    pressAll(
      play.run,
      rest.flatMap((bar) => keysFor(bar)),
    )
    play.advance(1e6)
    expect(play.score).toMatchObject({ clean: 4, bars: 4 })
  })

  it('counts a bar left to a tune only where a wrong key was in it', () => {
    const [C] = FIRST_CHORDS
    if (!C) throw new Error()
    const chart = [C, C, C, C].map((chord) => [chord])
    const id = 'improvising-1-5-123'
    const key = tuneNotes(0, 'major')
    const play = new PlayThrough(id, chart, 60, 0, [], key)
    const second = play.run.bars[2]?.at ?? 0
    pressAll(play.run, [
      ...play.run.bars.flatMap((bar) => keysFor(bar)),
      { note: 77, at: second + 1000 },
      { note: 78, at: second + 2000 },
    ])
    play.advance(1e6)
    expect(play.results).toEqual([true, false, true, null])
    expect(play.score).toMatchObject({ clean: 2, bars: 3 })
  })

  it('brings the grid back for wrong keys in bars left to a tune too', () => {
    const [C] = FIRST_CHORDS
    if (!C) throw new Error()
    const chart = Array.from({ length: 6 }, () => [C])
    // The odd ones of the chart are left to a tune.
    const needsGrid = (late: readonly number[], wrong: readonly number[]) => {
      const id = 'improvising-1-5-123'
      const key = tuneNotes(0, 'major')
      const play = new PlayThrough(id, chart, 60, 0, [], key)
      const own = ({ index }: { index: number }) => index - 1
      pressAll(play.run, [
        ...play.run.bars.flatMap((bar) =>
          keysFor(bar, late.includes(own(bar)) ? { off: 280 } : {}),
        ),
        ...play.run.bars
          .filter((bar) => wrong.includes(own(bar)))
          .map(({ at }) => ({ note: 78, at: at + 2000 })),
      ])
      play.advance(1e6)
      return play.needsGrid
    }
    expect(needsGrid([], [1])).toBe(false)
    expect(needsGrid([2], [1])).toBe(true)
    // A rest between two slipped bars is no clean bar.
    expect(needsGrid([0, 2], [])).toBe(true)
    expect(needsGrid([0, 4], [])).toBe(false)
  })

  it('costs a slipped bar alone, wherever the player joins back in', () => {
    const play = playAll([3, 4], [9])
    expect(play.score.clean).toBe(13)
    expect(play.results.flatMap((clean, i) => (clean ? [] : [i]))).toEqual([
      3, 4, 9,
    ])
  })

  it('is not over before its last bar is', () => {
    const play = new PlayThrough('straight-beat', bars, 90, 0)
    play.advance(play.run.endsAt - 1)
    expect(play.isOver).toBe(false)
  })
})

describe('help in a play', () => {
  it('is needed after two slipped bars in a row, and stays', () => {
    expect(playAll([3, 5]).needsGrid).toBe(false)
    expect(playAll([3, 4]).needsGrid).toBe(true)
  })

  it('knows whether anybody played', () => {
    const play = new PlayThrough('straight-beat', bars, 90, 0)
    expect(play.touched).toBe(false)
    play.press(30, 10)
    expect(play.touched).toBe(true)
  })
})

describe('the tune', () => {
  it('sounds in time with the bars, its pickup in the count', () => {
    const play = new PlayThrough('straight-beat', bars, 60, 1000, [
      { start: -1, length: 1, midi: 67 },
      { start: 0, length: 2, midi: 72 },
    ])
    const notes = play.run
      .soundsUntil(Infinity)
      .filter(({ kind }) => kind === 'note')
    expect(notes).toEqual([
      { kind: 'note', at: 4000, midi: 67, lengthMs: 950, tune: true },
      { kind: 'note', at: 5000, midi: 72, lengthMs: 1900, tune: true },
    ])
  })
})

describe('the score', () => {
  const score = (clean: number, beatsPerMinute = 90): PlayScore => ({
    clean,
    bars: 16,
    beatsPerMinute,
  })

  it('takes 9 of 10 bars clean, at the target tempo', () => {
    expect(isClean({ clean: 9, bars: 10, beatsPerMinute: 60 })).toBe(true)
    expect(isClean(score(15))).toBe(true)
    expect(isClean(score(14))).toBe(false)
    expect(isUpToSpeed(score(16), 'straight-beat')).toBe(true)
    expect(isUpToSpeed(score(16, 85), 'straight-beat')).toBe(false)
    expect(isClean({ clean: 0, bars: 0, beatsPerMinute: 60 })).toBe(false)
  })

  it('moves the next tempo', () => {
    expect(nextTempo(score(16, 70), 'straight-beat')).toBe(75)
    expect(nextTempo(score(16, 88), 'straight-beat')).toBe(90)
    expect(nextTempo(score(10, 70), 'straight-beat')).toBe(70)
    expect(nextTempo(score(3, 70), 'straight-beat')).toBe(65)
    expect(nextTempo(score(3, 60), 'straight-beat')).toBe(60)
  })

  it('goes half the way up in a review', () => {
    const next = (clean: number, tempo: number) =>
      nextTempo(score(clean, tempo), 'oom-pah', { review: true })
    expect(next(16, 60)).toBe(85)
    expect(next(16, 85)).toBe(100)
    expect(next(16, 110)).toBe(112)
    expect(next(16, 112)).toBe(112)
    expect(next(3, 85)).toBe(80)
  })
})
