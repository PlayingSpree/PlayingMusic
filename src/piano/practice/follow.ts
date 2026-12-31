// Following a player through written music at their own speed (PIANO.md §6.8):
// a machine over a plain list of spots, each the keys that go down together. It
// waits at a spot until all of them are, however long that takes. Which music it
// is, how it is drawn and what the result is worth are the caller's.
//
// Its input is the held keys, like every judge's here (§6.2); only a key going
// down counts, so holding on to earlier notes is always fine.

import { SLIP_MS, TOGETHER_MS } from './tolerances'

export { SLIP_MS, TOGETHER_MS }

export interface PlayedSpot {
  // When its first right key went down, which is when the note sounded.
  startedAt: number
  slips: number
  // The wrong keys pressed there, each once, in the order they came.
  wrong: readonly number[]
  // A wrong key came after its first right one, so the hunt for the rest is in
  // the time since `startedAt`.
  broken?: true
  // Read on past (readOn.ts): the notes that never came, and whether nothing was
  // played there at all, so that `startedAt` says nothing.
  missing?: readonly number[]
  silent?: true
}

export interface FollowState {
  position: number // the spot being waited on; the count of them when done
  played: readonly PlayedSpot[]
  slips: number // at this spot
  // The last slip's keys, shown until the spot is right.
  wrong: readonly number[]
  done: boolean
}

export class ScoreFollower {
  private readonly spots: readonly (readonly number[])[]
  private readonly together: (spot: number) => number
  private held: ReadonlySet<number>
  private downAt = new Map<number, number>()
  private wrongHere: number[] = []
  private lastWrongAt = -Infinity
  private lastDoneAt = -Infinity
  private current: FollowState

  // `held` is what is down already: it was played for something else, and
  // counts again only once pressed again. `together` is how far apart one spot's
  // keys may land, for music where some chords are rolled.
  constructor(
    spots: readonly (readonly number[])[],
    held: ReadonlySet<number> = new Set(),
    together: (spot: number) => number = () => TOGETHER_MS,
  ) {
    this.spots = spots
    this.together = together
    this.held = new Set(held)
    this.current = {
      position: 0,
      played: [],
      slips: 0,
      wrong: [],
      done: spots.length === 0,
    }
  }

  get state(): FollowState {
    return this.current
  }

  // What is down, without judging any of it: it counts once pressed again.
  hold(held: ReadonlySet<number>): void {
    this.held = new Set(held)
  }

  onHeld(held: ReadonlySet<number>, now: number): FollowState {
    const pressed = [...held].filter((note) => !this.held.has(note))
    this.held = new Set(held)
    for (const note of pressed) this.press(note, now)
    return this.current
  }

  private press(note: number, now: number): void {
    const spot = this.spots[this.current.position]
    if (spot === undefined) {
      // Over, but for a key brushed along with the last spot.
      const over = now - this.lastDoneAt > SLIP_MS
      if (!over && !this.spots.at(-1)?.includes(note)) this.slip(note, now)
      return
    }
    if (!spot.includes(note)) {
      this.slip(note, now)
      return
    }
    this.downAt.set(note, now)
    const within = this.together(this.current.position)
    const complete = spot.every((key) => {
      const at = this.downAt.get(key)
      return at !== undefined && (this.held.has(key) || now - at <= within)
    })
    if (complete) this.finish(spot, now)
  }

  private finish(spot: readonly number[], now: number): void {
    const startedAt = Math.min(
      ...spot.map((key) => this.downAt.get(key) ?? now),
    )
    const { position, played, slips } = this.current
    this.current = {
      position: position + 1,
      played: [
        ...played,
        {
          startedAt,
          slips,
          wrong: this.wrongHere,
          ...(now > startedAt &&
            this.lastWrongAt >= startedAt && { broken: true }),
        },
      ],
      slips: 0,
      wrong: [],
      done: position + 1 === this.spots.length,
    }
    this.downAt = new Map()
    this.wrongHere = []
    this.lastWrongAt = -Infinity
    this.lastDoneAt = now
  }

  private slip(note: number, now: number): void {
    const { played, slips, wrong } = this.current
    const before = played[played.length - 1]
    if (
      now - this.lastDoneAt <= SLIP_MS &&
      this.downAt.size === 0 &&
      before !== undefined
    ) {
      // Brushed along with the spot just finished, so it is that one's.
      const late = {
        ...before,
        slips: Math.max(1, before.slips),
        wrong: before.wrong.includes(note)
          ? before.wrong
          : [...before.wrong, note],
      }
      this.current = { ...this.current, played: [...played.slice(0, -1), late] }
      return
    }
    const same = now - this.lastWrongAt <= SLIP_MS
    this.lastWrongAt = now
    if (!this.wrongHere.includes(note)) {
      this.wrongHere = [...this.wrongHere, note]
    }
    this.current = {
      ...this.current,
      slips: same ? slips : slips + 1,
      wrong: same ? [...new Set([...wrong, note])] : [note],
    }
  }
}
