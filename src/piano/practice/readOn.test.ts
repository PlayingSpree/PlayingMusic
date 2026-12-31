import { describe, expect, it } from 'vitest'
import { ReadOnFollower } from './readOn'

const [C, D, E, F, G, A] = [60, 62, 64, 65, 67, 69]
const TUNE = [[C], [D], [E], [F], [G]]

// Presses keys one after another, half a second apart; keys in a list go down
// together.
function play(spots: number[][], keys: (number | number[])[]) {
  const follower = new ReadOnFollower(spots)
  keys.forEach((key, i) => {
    const at = i * 500
    follower.onHeld(new Set([key].flat()), at)
    follower.onHeld(new Set(), at + 200)
  })
  return { follower, state: follower.state }
}

// The spots that went wrong, with what was played there and what was not.
const slips = ({ state }: ReturnType<typeof play>) =>
  state.played.flatMap(({ slips, wrong, missing }, spot) =>
    slips > 0 ? [{ spot, wrong, missing }] : [],
  )

describe('ReadOnFollower', () => {
  it('goes through a page played right', () => {
    const page = play(TUNE, [C, D, E, F, G])
    expect(page.state.done).toBe(true)
    expect(page.state.played.map(({ startedAt }) => startedAt)).toEqual([
      0, 500, 1000, 1500, 2000,
    ])
    expect(slips(page)).toEqual([])
  })

  it('takes a wrong key for the note it stands for, and goes on', () => {
    const page = play(TUNE, [C, D, A, F, G])
    expect(page.state.done).toBe(true)
    expect(slips(page)).toEqual([{ spot: 2, wrong: [A], missing: [E] }])
    expect(play(TUNE, [C, D, A]).state.position).toBe(3)
  })

  it('sees a wrong key that was put right as one mistake', () => {
    const page = play(TUNE, [C, D, A, E, F, G])
    expect(page.state.done).toBe(true)
    expect(slips(page)).toEqual([{ spot: 2, wrong: [A], missing: [] }])
    expect(page.state.played[2]?.startedAt).toBe(1500)
  })

  it('finds the place again after a note left out', () => {
    const page = play(TUNE, [C, D, F, G])
    expect(page.state.done).toBe(true)
    expect(slips(page)).toEqual([{ spot: 2, wrong: [], missing: [E] }])
    expect(page.state.played[2]).toMatchObject({ silent: true, broken: true })
  })

  it('tells repeated notes from a wrong key put right', () => {
    const repeated = [[C], [C], [E], [F]]
    expect(slips(play(repeated, [D, C, E, F]))).toEqual([
      { spot: 0, wrong: [D], missing: [C] },
    ])
    expect(slips(play(repeated, [D, C, C, E, F]))).toEqual([
      { spot: 0, wrong: [D], missing: [] },
    ])
  })

  it('ends on a last note played wrong', () => {
    const page = play(TUNE, [C, D, E, F, A])
    expect(page.state.done).toBe(true)
    expect(slips(page)).toEqual([{ spot: 4, wrong: [A], missing: [G] }])
  })

  it('ends on its last note after one left out just before', () => {
    const page = play([[C], [D], [D], [C]], [C, D, C])
    expect(page.state.done).toBe(true)
    expect(slips(page)).toHaveLength(1)
  })

  it('ends in time when the last notes came by another way', () => {
    // The first D is the second note, with three to come.
    const { follower } = play([[C], [D], [E], [F], [D]], [C, D])
    expect(follower.onTime(4400).done).toBe(false)
    const near = play([[C], [E], [F], [D]], [C, D]).follower
    expect(near.state.done).toBe(false)
    expect(near.onTime(4600).done).toBe(true)
    expect(near.state.played.map(({ slips }) => slips)).toEqual([0, 1, 1, 0])
  })

  it('has one mistake for a chord with a wrong key in it', () => {
    const page = play([[C, E, G], [D], [F]], [[C, F, G], D, F])
    expect(page.state.done).toBe(true)
    expect(slips(page)).toEqual([{ spot: 0, wrong: [F], missing: [E] }])
  })

  it('puts a brushed key with the note it came along with', () => {
    const follower = new ReadOnFollower(TUNE)
    const down = (at: number, ...keys: number[]) =>
      follower.onHeld(new Set(keys), at)
    down(0, C)
    down(500, D)
    down(540, D, A)
    down(700)
    down(1000, E)
    down(1500, F)
    down(2000, G)
    expect(follower.state.done).toBe(true)
    expect(follower.state.played[1]).toMatchObject({ slips: 1, wrong: [A] })
    expect(follower.state.played[2]).toMatchObject({ slips: 0 })
  })

  it('gives a last chord time for its other notes', () => {
    const { follower } = play([[C], [C, E, G]], [C, C])
    expect(follower.onTime(1000).done).toBe(false)
    expect(follower.onTime(2500).done).toBe(true)
    expect(follower.state.played[1]).toMatchObject({
      wrong: [],
      missing: [E, G],
    })

    // Thinking before it is no end.
    const thinking = play([[D], [C, E, G]], [D]).follower
    expect(thinking.onTime(60_000).done).toBe(false)
  })

  it('can be ended anywhere, with the rest missing', () => {
    const { follower } = play(TUNE, [C, D])
    const { played, done } = follower.finish()
    expect(done).toBe(true)
    expect(played.map(({ slips }) => slips)).toEqual([0, 0, 1, 1, 1])
    expect(played[4]).toMatchObject({ silent: true, missing: [G] })
  })

  it('leaves out keys held over from before the page', () => {
    const follower = new ReadOnFollower(TUNE, new Set([C]))
    follower.onHeld(new Set([C]), 0)
    expect(follower.state.position).toBe(0)
  })
})
