import { describe, expect, it } from 'vitest'
import { PieceFollower } from './follow'
import { keyRange } from './keyboards'
import { atSpeed, pieceSound, playerSpeed } from './sound'
import { leadIn, pieceSpots, spotKeys } from './spots'
import { written } from './testing'

// The left hand opens the bar alone, then runs under the right.
const NOTES = [
  { at: 0, midi: 43, staff: 1 },
  { at: 0.25, midi: 67 },
  { at: 0.25, midi: 71, kind: 'grace' as const },
  { at: 0.25, midi: 50, staff: 1 },
  { at: 0.375, midi: 55, staff: 1 },
  { at: 0.5, midi: 53, kind: 'grace' as const, staff: 1 },
  { at: 0.5, midi: 52, staff: 1 },
  { at: 0.75, midi: 69 },
  { at: 0.75, midi: 91 },
].map(written)
const BARS = [{ at: 0, tempo: 60, fifths: 0 }]
const RANGE = keyRange(49)

describe('the hand left out', () => {
  it('is not asked for, and is the app’s from each spot to the next', () => {
    const right = pieceSpots(NOTES, RANGE, 'right')
    expect(right.map(spotKeys)).toEqual([[67], [69]])
    expect(right.map(({ app }) => app.map(({ midi }) => midi))).toEqual([
      [50, 55, 53, 52],
      [91], // past the keyboard, as ever
    ])
    const left = pieceSpots(NOTES, RANGE, 'left')
    expect(left.map(spotKeys)).toEqual([[43], [50], [55], [52]])
    expect(left.map(({ app }) => app.map(({ midi }) => midi))).toEqual([
      [],
      [67, 71],
      [],
      [69, 91],
    ])
  })

  it('leads in when it comes first', () => {
    const lead = (hands: 'left' | 'both' | 'right') =>
      leadIn(NOTES, RANGE, hands).map(({ midi }) => midi)
    expect(lead('right')).toEqual([43])
    expect(lead('left')).toEqual([])
    expect(lead('both')).toEqual([])
    expect(leadIn(NOTES.slice(0, 1), RANGE, 'right')).toEqual([])
  })

  it('is no slip when played all the same', () => {
    const follower = new PieceFollower(pieceSpots(NOTES, RANGE, 'right'))
    follower.onHeld(new Set([43]), 1000)
    expect(follower.onHeld(new Set([50]), 2000).slips).toBe(0)
    follower.onHeld(new Set([50, 67]), 2100)
    expect(follower.onHeld(new Set([52]), 3000)).toMatchObject({
      position: 1,
      slips: 0,
    })
    expect(follower.onHeld(new Set([54]), 4000).slips).toBe(1)
  })
})

describe('playerSpeed', () => {
  const spots = pieceSpots(
    [0, 0.25, 0.5, 0.75, 1].map((at) => written({ at, midi: 60 })),
    RANGE,
  )
  const played = (times: number[], slipped: number[] = []) => ({
    played: times.map((startedAt, i) => ({
      startedAt,
      slips: slipped.includes(i) ? 1 : 0,
      wrong: [],
    })),
  })

  it('is what was known until there are two notes to go by', () => {
    expect(playerSpeed(spots, played([]), BARS)).toBe(1)
    expect(playerSpeed(spots, played([500]), BARS, 0.6)).toBe(0.6)
  })

  it('follows a slow hand, but not one wait or a slip', () => {
    // A quarter is 1000 ms as written.
    expect(playerSpeed(spots, played([0, 2000]), BARS)).toBeCloseTo(0.5)
    const waits = played([0, 2000, 4000, 13_000])
    expect(playerSpeed(spots, waits, BARS)).toBeCloseTo(0.5)
    expect(playerSpeed(spots, played([0, 9000], [1]), BARS)).toBe(1)
  })

  it('stays within reason', () => {
    expect(playerSpeed(spots, played([0, 60_000]), BARS)).toBe(0.25)
    expect(playerSpeed(spots, played([0, 1]), BARS)).toBe(1.5)
  })

  it('stretches the sound', () => {
    const sound = pieceSound([written({ at: 0.25, midi: 50 })], BARS)
    const [note] = atSpeed(sound, 0.5, 300)
    expect(note).toMatchObject({ midi: 50, atMs: 2300 })
    expect(note?.durationMs).toBeCloseTo((sound[0]?.durationMs ?? 0) * 2)
  })
})
