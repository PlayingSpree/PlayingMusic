import { describe, expect, it } from 'vitest'
import { ScoreFollower, SLIP_MS, TOGETHER_MS } from './follow'

// Plays key events: +60 down, -60 up, each at its time.
function play(
  spots: number[][],
  events: [key: number, at: number][],
  heldBefore: number[] = [],
) {
  const held = new Set(heldBefore)
  const follower = new ScoreFollower(spots, held)
  for (const [key, at] of events) {
    if (key > 0) held.add(key)
    else held.delete(-key)
    follower.onHeld(new Set(held), at)
  }
  return follower.state
}

describe('ScoreFollower', () => {
  it('goes through single notes, held over or not', () => {
    const legato = play(
      [[60], [62], [64]],
      [
        [60, 0],
        [62, 500],
        [-60, 600],
        [64, 1000],
      ],
    )
    expect(legato.done).toBe(true)
    expect(legato.played.map((spot) => spot.startedAt)).toEqual([0, 500, 1000])
    expect(legato.played.every((spot) => spot.slips === 0)).toBe(true)
  })

  it('waits at a wrong key and keeps count of slips', () => {
    const waiting = play(
      [[60], [62]],
      [
        [60, 0],
        [64, 500],
        [-64, 700],
        [65, 900],
      ],
    )
    expect(waiting).toMatchObject({ position: 1, slips: 2, wrong: [65] })
    const after = play(
      [[60], [62]],
      [
        [60, 0],
        [64, 500],
        [-64, 700],
        [65, 900],
        [62, 1200],
      ],
    )
    expect(after.done).toBe(true)
    expect(after.wrong).toEqual([])
    expect(after.played[1]).toEqual({
      startedAt: 1200,
      slips: 2,
      wrong: [64, 65],
    })
  })

  it('marks a key that bounces once', () => {
    const state = play(
      [[60]],
      [
        [66, 0],
        [-66, 20],
        [66, 50],
      ],
    )
    expect(state).toMatchObject({ slips: 1, wrong: [66] })
  })

  it('counts a bounced key inside a chord once, and the chord as broken', () => {
    const state = play(
      [[48, 60]],
      [
        [48, 0],
        [62, 300],
        [-62, 320],
        [62, 350],
        [60, 900],
      ],
    )
    expect(state.played[0]).toEqual({
      startedAt: 0,
      slips: 1,
      wrong: [62],
      broken: true,
    })
  })

  it('takes several wrong keys at once as one slip', () => {
    const state = play(
      [[60]],
      [
        [61, 0],
        [63, SLIP_MS],
        [66, SLIP_MS + 400],
      ],
    )
    expect(state).toMatchObject({ slips: 2, wrong: [66] })
  })

  it('wants the written octave', () => {
    expect(play([[60]], [[72, 0]])).toMatchObject({ position: 0, slips: 1 })
  })

  it('finishes a chord whatever order its keys come in', () => {
    const chord = [48, 52, 55, 72] // both hands
    const state = play(
      [chord],
      [
        [72, 0],
        [55, 30],
        [48, 60],
        [52, 400],
      ],
    )
    expect(state.done).toBe(true)
    // It sounded when the first of them did.
    expect(state.played[0]).toMatchObject({ startedAt: 0, slips: 0 })
  })

  it('lets a chord land slightly apart, but not one key after another', () => {
    const apart = (gap: number) =>
      play(
        [[48, 60]],
        [
          [48, 0],
          [-48, gap - 10],
          [60, gap],
        ],
      ).done
    expect(apart(TOGETHER_MS)).toBe(true)
    expect(apart(TOGETHER_MS + 50)).toBe(false)
  })

  it('keeps the right keys of a chord through a wrong one', () => {
    const state = play(
      [[48, 60]],
      [
        [48, 0],
        [62, 200],
        [-62, 500],
        [60, 900],
      ],
    )
    expect(state.played[0]).toEqual({
      startedAt: 0,
      slips: 1,
      wrong: [62],
      broken: true,
    })
  })

  it('never takes a single note for a broken chord', () => {
    // Wrong and right key in the same instant: nothing was hunted for after.
    const state = play(
      [[60], [62]],
      [
        [59, 0],
        [60, 0],
      ],
    )
    expect(state.played[0]).toEqual({ startedAt: 0, slips: 1, wrong: [59] })
  })

  it('tells a wrong key before a chord from one inside it', () => {
    const before = play(
      [[48, 60]],
      [
        [62, 0],
        [-62, 300],
        [48, 900],
        [60, 920],
      ],
    )
    expect(before.played[0]).toEqual({ startedAt: 900, slips: 1, wrong: [62] })
  })

  it('gives a key brushed along with the right one to that spot', () => {
    const state = play(
      [[60], [64]],
      [
        [60, 0],
        [62, 20],
        [64, 800],
      ],
    )
    expect(state.played.map((spot) => spot.slips)).toEqual([1, 0])
    expect(state.played[0]?.wrong).toEqual([62])
  })

  it('wants a repeated note pressed again', () => {
    const once = play([[60], [60]], [[60, 0]])
    expect(once.position).toBe(1)
    const twice = play(
      [[60], [60]],
      [
        [60, 0],
        [-60, 300],
        [60, 500],
      ],
    )
    expect(twice.done).toBe(true)
  })

  it('takes nothing already held as played', () => {
    expect(play([[60]], [[-60, 100]], [60]).position).toBe(0)
    const again = play(
      [[60]],
      [
        [-60, 100],
        [60, 200],
      ],
      [60],
    )
    expect(again.done).toBe(true)
  })

  it('ignores what is played after the end', () => {
    const state = play(
      [[60]],
      [
        [60, 0],
        [62, 900],
      ],
    )
    expect(state.played).toHaveLength(1)
    expect(state.played[0]?.slips).toBe(0)
  })
})
