// Following a player who isn't told what went wrong (PIANO.md §6.8, No marks). The
// ScoreFollower waits at a spot until it is right, which without marks would leave
// them stuck with no idea why. This one never waits: a wrong key is taken for the
// note it was meant to be, and the page goes on.
//
// Which note a key was meant for is often clear only from the keys after it: a
// wrong one alone is a misread note, but followed by the right one it was put
// right, and a note left out shows when the next one comes. So every key is kept,
// and the page is the cheapest way to lay all of them along the written notes, as
// in comparing two texts.

import type { FollowState, PlayedSpot } from './follow'
import { SLIP_MS, TOGETHER_MS } from './tolerances'

// What each kind of mistake costs. One key for another is a single mistake, so it
// is less than a note left out and a key too many together, and a little less than
// either alone: the last note played wrong is still the last note.
const INSTEAD = 1
const LEFT_OUT = 1.2
const TOO_MANY = 1.2
// Brushed along with another key, or a right one that bounced.
const BRUSHED = 0.5
const BOUNCED = 0.1
// How many keys too many may lie among those of one chord.
const STRAYS_WITHIN = 2
// A last chord that lacks a note is over once no key came for this long.
const LAST_CHORD_MS = 2000
// The page's last notes came and then nothing for this long, so it is over, though
// by the count a note or two before them never came.
const ENDED_MS = 4000

const EXTRA = -1 // the way back: this key belongs to no spot

interface Press {
  note: number
  at: number
}

// The keys pressed so far against the spots so far: what it costs, and how many of
// the last keys the last spot took.
interface Cell {
  cost: number
  took: number
}

export class ReadOnFollower {
  private readonly spots: readonly (readonly number[])[]
  private held: ReadonlySet<number>
  private readonly presses: Press[] = []
  // By keys pressed, then by spots gone past.
  private readonly table: Cell[][]
  private current: FollowState

  constructor(
    spots: readonly (readonly number[])[],
    held: ReadonlySet<number> = new Set(),
  ) {
    this.spots = spots
    this.held = new Set(held)
    this.table = [this.row(0)]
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

  onHeld(held: ReadonlySet<number>, now: number): FollowState {
    const pressed = [...held].filter((note) => !this.held.has(note))
    this.held = new Set(held)
    if (this.current.done || pressed.length === 0) return this.current
    for (const note of pressed) {
      this.presses.push({ note, at: now })
      this.table.push(this.row(this.presses.length))
    }
    return this.settle()
  }

  // Only the page's last chord can be over by time alone.
  onTime(now: number): FollowState {
    const last = this.presses.at(-1)
    if (this.current.done || last === undefined) return this.current
    const rest = now - last.at
    const over =
      (rest >= LAST_CHORD_MS && this.begun() === this.spots.length) ||
      (rest >= ENDED_MS && this.endsRight(2 * LEFT_OUT))
    return over ? this.finish(this.spots.length) : this.current
  }

  // Ends the page where it is, for a player who has: what they never came to is
  // missing.
  finish(begun = this.begun()): FollowState {
    this.current = {
      ...this.current,
      played: this.playedTo(begun),
      position: Math.max(this.current.position, begun),
      done: true,
    }
    return this.current
  }

  private settle(): FollowState {
    const reached = this.reached()
    const done = reached === this.spots.length && this.lastIsFull()
    this.current = {
      ...this.current,
      // A key can show that an earlier one was meant otherwise, but a bar that
      // was entered stays entered.
      position: Math.max(this.current.position, reached),
      ...(done && { played: this.playedTo(reached), done }),
    }
    return this.current
  }

  // How many spots the keys go past at the least cost; the fewest, of equals.
  private reached(): number {
    const row = this.table.at(-1) ?? []
    let best = 0
    row.forEach(({ cost }, spots) => {
      if (cost < (row[best]?.cost ?? Infinity) - 1e-9) best = spots
    })
    return best === this.spots.length - 1 && this.endsRight(LEFT_OUT - INSTEAD)
      ? this.spots.length
      : best
  }

  // Whether the page's last notes were just played, if that costs no more than
  // `most` over the cheapest way. A note left out right before them costs a little
  // more than a wrong key would, and no other key is to come that could settle it.
  private endsRight(most: number): boolean {
    const asked = this.spots.at(-1)
    const count = this.presses.length
    if (asked === undefined || count < asked.length) return false
    // Of two notes alike the last key may as well be the first one's, so this is
    // asked for itself rather than read off the cheapest way.
    const keys = this.presses.slice(count - asked.length)
    if (spotCost(asked, keys) > 0) return false
    const cost = this.costAt(count - asked.length, this.spots.length - 1)
    const row = this.table.at(-1) ?? []
    return cost - Math.min(...row.map((cell) => cell.cost)) <= most + 1e-9
  }

  // The same with a chord that only some keys were played of, which until its
  // others come are keys too many before it.
  private begun(): number {
    const reached = this.reached()
    const { took } = this.table.at(-1)?.[reached] ?? { took: 0 }
    const partly = took === EXTRA && !this.brushed(this.presses.length - 1)
    return partly ? Math.min(reached + 1, this.spots.length) : reached
  }

  // Whether the last spot has as many keys as it asks for, right or wrong. Those of
  // a chord go down together. One from further back may be the spot before, put
  // right, which shows once the chord's others come: so it counts only where it is
  // right, and not that spot's too.
  private lastIsFull(): boolean {
    const took = this.table.at(-1)?.at(-1)?.took ?? 0
    const asked = this.spots.at(-1) ?? []
    if (took === EXTRA) return true
    if (took < asked.length) return false
    const keys = this.presses.slice(this.presses.length - took)
    const [first, last] = [keys[0], keys.at(-1)]
    if (!first || !last || last.at - first.at <= SLIP_MS) return true
    return (
      sorted(asked, keys).right.size === asked.length &&
      this.spots.at(-2)?.includes(first.note) !== true
    )
  }

  private row(count: number): Cell[] {
    const row: Cell[] = []
    for (let spots = 0; spots <= this.spots.length; spots++) {
      let best: Cell =
        count === 0
          ? { cost: spots === 0 ? 0 : Infinity, took: 0 }
          : {
              cost: this.costAt(count - 1, spots) + this.strayCost(count - 1),
              took: EXTRA,
            }
      const asked = this.spots[spots - 1]
      if (asked !== undefined) {
        const most = Math.min(count, asked.length + STRAYS_WITHIN)
        for (let took = 0; took <= most; took++) {
          const before =
            took === 0
              ? (row[spots - 1]?.cost ?? Infinity)
              : this.costAt(count - took, spots - 1)
          const keys = this.presses.slice(count - took, count)
          const cost = before + spotCost(asked, keys)
          if (cost < best.cost - 1e-9) best = { cost, took }
        }
      }
      row.push(best)
    }
    return row
  }

  private costAt(count: number, spots: number): number {
    return this.table[count]?.[spots]?.cost ?? Infinity
  }

  private strayCost(index: number): number {
    return this.brushed(index) ? BRUSHED : TOO_MANY
  }

  // Down along with the key before it.
  private brushed(index: number): boolean {
    const key = this.presses[index]
    const before = this.presses[index - 1]
    return (
      key !== undefined && before !== undefined && key.at - before.at <= SLIP_MS
    )
  }

  // What each spot got, read back along the cheapest way.
  private playedTo(reached: number): PlayedSpot[] {
    const keys: Press[][] = this.spots.map(() => [])
    const strays: Press[][] = this.spots.map(() => [])
    let count = this.presses.length
    let spots = reached
    while (count > 0 || spots > 0) {
      const took = this.table[count]?.[spots]?.took ?? 0
      if (took === EXTRA) {
        // A try at the note to come, or brushed along with the one before.
        const at = this.brushed(count - 1) ? spots - 1 : spots
        const near = Math.min(Math.max(at, 0), this.spots.length - 1)
        const key = this.presses[count - 1]
        if (key !== undefined) strays[near]?.unshift(key)
        count -= 1
      } else {
        keys[spots - 1] = this.presses.slice(count - took, count)
        count -= took
        spots -= 1
      }
    }
    let soundedAt = this.presses[0]?.at ?? 0
    return this.spots.map((asked, i) => {
      const { right, wrong } = sorted(asked, keys[i] ?? [])
      const missing = asked.filter((note) => !right.has(note))
      const stray = [...(strays[i] ?? []), ...wrong].map(({ note }) => note)
      const all = [...new Set(stray)]
      const first = Math.min(
        ...(right.size > 0 ? [...right.values()] : wrong.map(({ at }) => at)),
      )
      const silent = first === Infinity
      if (!silent) soundedAt = first
      return {
        startedAt: soundedAt,
        slips: all.length > 0 || missing.length > 0 ? 1 : 0,
        wrong: all,
        missing,
        // Nothing sounded, or something else did: no time to judge by.
        ...((silent || wrong.some(({ at }) => at > first)) && { broken: true }),
        ...(silent && { silent }),
      }
    })
  }
}

// When each right key of a spot went down, and the others. One that bounced is
// neither.
function sorted(asked: readonly number[], keys: readonly Press[]) {
  const right = new Map<number, number>()
  const wrong: Press[] = []
  let bounced = 0
  for (const key of keys) {
    const before = right.get(key.note)
    if (!asked.includes(key.note)) wrong.push(key)
    else if (before === undefined) right.set(key.note, key.at)
    else if (key.at - before <= TOGETHER_MS) bounced += 1
    else wrong.push(key)
  }
  return { right, wrong, bounced }
}

function spotCost(asked: readonly number[], keys: readonly Press[]): number {
  const { right, wrong, bounced } = sorted(asked, keys)
  const missing = asked.length - right.size
  const instead = Math.min(missing, wrong.length)
  return (
    instead * INSTEAD +
    (missing - instead) * LEFT_OUT +
    (wrong.length - instead) * TOO_MANY +
    bounced * BOUNCED
  )
}
