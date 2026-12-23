import { describe, expect, it } from 'vitest'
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
})
