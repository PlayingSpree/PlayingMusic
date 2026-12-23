import { describe, expect, it } from 'vitest'
import { PieceFollower, ROLL_MS, SHOW_KEYS_AFTER } from './follow'
import { keyRange } from './keyboards'
import { pieceSpots } from './spots'
import { written } from './testing'

function playing(notes: Parameters<typeof written>[0][], held: number[] = []) {
  const follower = new PieceFollower(
    pieceSpots(notes.map(written), keyRange(49)),
    new Set(held),
  )
  let now = 0
  return {
    follower,
    hold: (...keys: number[]) => {
      now += 200
      return follower.onHeld(new Set(keys), now)
    },
    wait: (ms: number) => {
      now += ms
    },
  }
}

const CHORD = [
  { at: 0, midi: 67 },
  { at: 0, midi: 43, staff: 1 },
  { at: 0, midi: 50, staff: 1 },
  { at: 0.25, midi: 69 },
]

describe('PieceFollower', () => {
  it('moves on once all of a spot is down, in any order, however slowly', () => {
    const { hold, wait } = playing(CHORD)
    expect(hold(50).position).toBe(0)
    wait(60_000)
    expect(hold(50, 67).position).toBe(0)
    expect(hold(50, 67, 43)).toMatchObject({ position: 1, slips: 0 })
    expect(hold(50, 43, 69).done).toBe(true)
  })

  it('stays put for a wrong key, and for the right one an octave off', () => {
    const { hold } = playing(CHORD)
    expect(hold(66)).toMatchObject({ position: 0, slips: 1, wrong: [66] })
    hold()
    expect(hold(79)).toMatchObject({ position: 0, slips: 2, wrong: [79] })
    hold()
    expect(hold(62).slips).toBe(SHOW_KEYS_AFTER)
    hold()
    expect(hold(43, 50, 67)).toMatchObject({ position: 1, slips: 0, wrong: [] })
  })

  it('doesn’t count a key held since before the piece', () => {
    const { hold } = playing([{ at: 0, midi: 60 }], [60])
    expect(hold(60, 64).position).toBe(0)
    hold()
    expect(hold(60).done).toBe(true)
  })

  it('takes a grace note as no slip, with its note or a moment late', () => {
    const notes = [
      { at: 0, midi: 71, kind: 'grace' as const },
      { at: 0, midi: 69 },
      { at: 0.5, midi: 66 },
      { at: 0.75, midi: 71 },
    ]
    const before = playing(notes)
    expect(before.hold(71)).toMatchObject({ position: 0, slips: 0 })
    expect(before.hold(71, 69).position).toBe(1)
    const late = playing(notes)
    late.hold(69)
    expect(late.hold(69, 71)).toMatchObject({ position: 1, slips: 0 })
    // Held on to, it isn't the B that comes later. Pressed again, it is.
    expect(late.hold(71, 66).position).toBe(2)
    expect(late.hold(71)).toMatchObject({ position: 2, slips: 0 })
    late.hold()
    expect(late.hold(71).done).toBe(true)
  })

  it('takes a trill as no slip, on into the note after it', () => {
    const { hold } = playing([
      { at: 0, midi: 66, length: 0.5, ornament: 'trill' },
      { at: 0.5, midi: 67 },
      { at: 0.75, midi: 69 },
      { at: 1, midi: 60 },
      { at: 1.25, midi: 62 },
    ])
    for (const key of [67, 66, 67, 66, 67, 66, 67]) {
      expect(hold(key).slips).toBe(0)
      hold()
    }
    expect(hold(69)).toMatchObject({ position: 3, slips: 0 })
    hold()
    expect(hold(66).slips).toBe(1)
  })

  it('takes a wide chord rolled and let go, but no narrow one', () => {
    const roll = (top: number) => {
      const { hold, wait } = playing([
        { at: 0, midi: 43, staff: 1 },
        { at: 0, midi: top, staff: 1 },
      ])
      hold(43)
      hold()
      wait(400)
      return { state: hold(top), wait, hold }
    }
    expect(roll(59).state.done).toBe(true)
    expect(roll(50).state.done).toBe(false)
    const slow = playing([
      { at: 0, midi: 43, staff: 1 },
      { at: 0, midi: 59, staff: 1 },
    ])
    slow.hold(43)
    slow.hold()
    slow.wait(ROLL_MS)
    expect(slow.hold(59).done).toBe(false)
  })

  it('counts a key brushed along with the last note, but none of the free ones', () => {
    // A key 30 ms after the last note.
    const brushed = (key: number) => {
      const follower = new PieceFollower(
        pieceSpots(
          [
            written({ at: 0, midi: 67 }),
            written({ at: 0, midi: 43, staff: 1 }),
          ],
          keyRange(49),
          'right',
        ),
      )
      follower.onHeld(new Set([67]), 1000)
      follower.onHeld(new Set([67, key]), 1030)
      return follower.state
    }
    expect(brushed(68)).toMatchObject({ done: true, played: [{ slips: 1 }] })
    expect(brushed(43)).toMatchObject({ done: true, played: [{ slips: 0 }] })
  })
})
