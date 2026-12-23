import { describe, expect, it } from 'vitest'
import { DEFAULT_TEMPO, pieceClock, pieceSound } from './sound'
import { written } from './testing'

const bar = (at: number, tempo = 0) => ({ at, tempo, fifths: 0 })

describe('pieceClock', () => {
  it('follows each bar’s tempo', () => {
    // Four quarters at 60, then at 120.
    const clock = pieceClock([bar(0, 60), bar(1, 120), bar(2, 0)])
    expect([0, 0.25, 1, 1.25, 2, 2.25].map(clock)).toEqual([
      0, 1000, 4000, 4500, 6000, 6500,
    ])
  })

  it('follows one that changes inside a bar, and an unmarked bar goes on', () => {
    const slows = { ...bar(0, 120), tempos: [{ at: 0.5, tempo: 60 }] }
    const clock = pieceClock([slows, bar(1)])
    expect([0.5, 0.75, 1, 1.25].map(clock)).toEqual([1000, 2000, 3000, 4000])
  })

  it('takes a file without one at the default', () => {
    expect(pieceClock([bar(0)])(0.25)).toBeCloseTo(60_000 / DEFAULT_TEMPO)
    expect(pieceClock([])(1)).toBe(0)
  })
})

describe('pieceSound', () => {
  it('plays a tied note once, and a grace note ahead of its note', () => {
    const sound = pieceSound(
      [
        written({ at: 0, midi: 74, length: 0.5 }),
        written({ at: 0.25, midi: 74, kind: 'tied', length: 0.5 }),
        written({ at: 0.5, midi: 70, kind: 'grace', length: 0.125 }),
        written({ at: 0.5, midi: 71, kind: 'grace', length: 0.125 }),
        written({ at: 0.5, midi: 69 }),
      ],
      [bar(0, 60)],
    )
    expect(sound.map(({ midi, atMs }) => [midi, atMs])).toEqual([
      [74, 0],
      [70, 1820],
      [71, 1910],
      [69, 2000],
    ])
    expect(sound[0]?.durationMs).toBeGreaterThan(1800)
  })

  it('counts from where it is asked to', () => {
    const [note] = pieceSound(
      [written({ at: 1.25, midi: 91 })],
      [bar(0, 60)],
      1,
    )
    expect(note?.atMs).toBe(1000)
  })
})
