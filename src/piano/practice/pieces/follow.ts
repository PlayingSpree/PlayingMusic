// Following the player through a piece that waits for them (PIANO.md §6.9):
// Reading's follower, with the keys a trill or a grace note takes kept from
// counting as slips. Pure.

import { ScoreFollower, TOGETHER_MS, type FollowState } from '../follow'
import { ROLL_MS } from '../tolerances'
import { spotKeys, type PieceSpot } from './spots'

export { ROLL_MS }

// After this many slips on a spot the right keys light up, as on a scale run
// (§6.4).
export const SHOW_KEYS_AFTER = 3

export class PieceFollower {
  private readonly spots: readonly PieceSpot[]
  private readonly follower: ScoreFollower
  private held: ReadonlySet<number>
  // Free keys still down. They stay out until let go: held on to, one could be
  // the next spot's note.
  private readonly ignored = new Set<number>()

  constructor(
    spots: readonly PieceSpot[],
    held: ReadonlySet<number> = new Set(),
  ) {
    this.spots = spots
    this.held = new Set(held)
    this.follower = new ScoreFollower(spots.map(spotKeys), held, (spot) =>
      spots[spot]?.rolled ? ROLL_MS : TOGETHER_MS,
    )
  }

  get state(): FollowState {
    return this.follower.state
  }

  // Keys that are no notes, as while something else is asked.
  hold(held: ReadonlySet<number>): void {
    for (const key of this.ignored) {
      if (!held.has(key)) this.ignored.delete(key)
    }
    this.held = new Set(held)
    this.follower.hold(
      new Set([...held].filter((key) => !this.ignored.has(key))),
    )
  }

  onHeld(held: ReadonlySet<number>, now: number): FollowState {
    const spot = this.spots[this.state.position] ?? this.spots.at(-1)
    for (const key of this.ignored) {
      if (!held.has(key)) this.ignored.delete(key)
    }
    for (const key of held) {
      const pressed = !this.held.has(key)
      if (pressed && spot?.free.has(key) && !spotKeys(spot).includes(key)) {
        this.ignored.add(key)
      }
    }
    this.held = new Set(held)
    return this.follower.onHeld(
      new Set([...held].filter((key) => !this.ignored.has(key))),
      now,
    )
  }
}
