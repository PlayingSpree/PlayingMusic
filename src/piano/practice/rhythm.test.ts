import { describe, expect, it } from 'vitest'
import { spotsOf } from '../theory'
import { generatePage, READING_LEVELS, seededRng } from './reading'
import { readRhythm, type TimedSpot } from './rhythm'

const Q = 12

// Notes of these lengths, played for these times (ms).
function played(notes: [ticks: number, ms: number][]): TimedSpot[] {
  let at = 0
  let startedAt = 1000
  const spots = [{ at, startedAt, slipped: false }]
  for (const [ticks, ms] of notes) {
    at += ticks
    startedAt += ms
    spots.push({ at, startedAt, slipped: false })
  }
  return spots
}

const steady = (msPerQuarter: number, ...ticks: number[]) =>
  played(ticks.map((t) => [t, (t / Q) * msPerQuarter]))

describe('readRhythm', () => {
  it('finds steady playing in rhythm at any speed', () => {
    for (const pace of [300, 800, 2000, 4000]) {
      const { judged, faults } = readRhythm(
        steady(pace, Q, Q, 2 * Q, 6, 6, Q, 18, 6, 2 * Q),
      )
      expect(judged).toHaveLength(9)
      expect(faults).toEqual([])
    }
  })

  it('marks a half note played as a quarter', () => {
    const notes = played([
      [Q, 1000],
      [Q, 1000],
      [2 * Q, 1000],
      [Q, 1000],
      [Q, 1000],
      [2 * Q, 2000],
    ])
    const { faults } = readRhythm(notes)
    expect(faults).toHaveLength(1)
    expect(faults[0]).toMatchObject({
      spot: 2,
      kind: 'short',
      writtenTicks: 24,
    })
    expect(faults[0]?.playedTicks).toBeCloseTo(12)
  })

  it('tells a dotted note from a plain one, both ways', () => {
    const others: [number, number][] = [
      [Q, 1000],
      [Q, 1000],
      [2 * Q, 2000],
      [Q, 1000],
    ]
    const plain = readRhythm(played([...others, [18, 1000], [6, 500]]))
    expect(plain.faults.map((f) => f.kind)).toEqual(['short'])
    const dotted = readRhythm(played([...others, [Q, 1500], [Q, 1000]]))
    expect(dotted.faults.map((f) => f.kind)).toEqual(['long'])
  })

  it('calls a long wait a stop', () => {
    const { faults } = readRhythm(
      played([
        [Q, 800],
        [Q, 800],
        [Q, 4800],
        [Q, 800],
        [Q, 800],
      ]),
    )
    expect(faults).toMatchObject([{ spot: 2, kind: 'stop', ms: 4800 }])
  })

  it('leaves out the wait a wrong key caused', () => {
    const spots = steady(800, Q, Q, Q, Q)
    const slipped = spots.map((spot, i) =>
      i >= 2 ? { ...spot, startedAt: spot.startedAt + 3000 } : spot,
    )
    slipped[2] = { ...slipped[2]!, slipped: true }
    expect(readRhythm(slipped)).toEqual({ judged: [0, 2, 3], faults: [] })
  })

  it('follows a tempo that drifts', () => {
    const notes = Array.from({ length: 40 }, (_, i): [number, number] => [
      Q,
      700 + i * 25,
    ])
    expect(readRhythm(played(notes)).faults).toEqual([])
  })

  it('has nothing to say about one note', () => {
    expect(readRhythm(played([]))).toEqual({ judged: [], faults: [] })
  })

  it('leaves even playing alone on real pages, wobbles and all', () => {
    let judged = 0
    let faults = 0
    for (const { level } of READING_LEVELS) {
      for (let seed = 0; seed < 60; seed++) {
        const rng = seededRng(seed + 1)
        // Two uniform draws make a bell: mostly within a twentieth of a beat,
        // never more than an eighth.
        const wobble = () => (rng() + rng() - 1) * 0.12
        const quarterMs = 500 + rng() * 1500
        const spots = spotsOf(generatePage(level, seed).score).map((spot) => ({
          at: spot.at,
          startedAt: (spot.at / Q) * quarterMs + wobble() * quarterMs,
          slipped: false,
        }))
        const reading = readRhythm(spots)
        judged += reading.judged.length
        faults += reading.faults.length
      }
    }
    expect(judged).toBeGreaterThan(10_000)
    expect(faults / judged).toBeLessThan(0.005)
  })
})
