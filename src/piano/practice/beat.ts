// Playing written music to a beat that doesn't wait (PIANO.md §6.8): every note
// has its moment, and a key pressed is matched to the nearest moment that wants
// it. Like the follower, it knows only a list of notes.

// This close to its moment, a note is on the beat.
export const ON_BEAT_MS = 200
// The least a note's moment reaches: pressed within it, the key was read right
// even if it came early or late.
const MIN_REACH_MS = 450

export interface TimedNotes {
  atMs: number // from the first downbeat
  notes: readonly number[]
}

export interface BeatSpot {
  // How far off its latest or earliest note was, whichever is worse; null when
  // none was played. Negative is early.
  offMs: number | null
  missing: readonly number[]
  wrong: readonly number[]
}

export interface BeatState {
  position: number // the spot whose moment it is
  entered: number // the last spot whose moment has come, -1 before the first
  hit: ReadonlySet<number>
  missed: ReadonlySet<number>
  wrong: readonly number[] // at the position
  slips: number
  done: boolean
}

interface Played {
  off: Map<number, number>
  wrong: number[]
}

export class BeatFollower {
  private readonly spots: readonly TimedNotes[]
  private readonly reach: number
  private readonly played: Played[]
  private held: ReadonlySet<number>
  private now = -Infinity

  constructor(
    spots: readonly TimedNotes[],
    beatMs: number,
    held: ReadonlySet<number> = new Set(),
  ) {
    this.spots = spots
    this.reach = Math.max(MIN_REACH_MS, beatMs / 2)
    this.played = spots.map(() => ({ off: new Map(), wrong: [] }))
    this.held = new Set(held)
  }

  // Times are from the first downbeat; the count-in is negative.
  onHeld(held: ReadonlySet<number>, at: number): BeatState {
    const pressed = [...held].filter((note) => !this.held.has(note))
    this.held = new Set(held)
    this.now = Math.max(this.now, at)
    for (const note of pressed) this.press(note, at)
    return this.state
  }

  onTime(at: number): BeatState {
    this.now = Math.max(this.now, at)
    return this.state
  }

  private press(note: number, at: number): void {
    const first = this.spots[0]
    // Trying the keys during the count-in is nobody's mistake.
    if (first === undefined || at < first.atMs - this.reach) return
    let wanted = -1
    let nearest = 0
    this.spots.forEach((spot, i) => {
      const off = Math.abs(at - spot.atMs)
      if (off < Math.abs(at - (this.spots[nearest]?.atMs ?? 0))) nearest = i
      if (off > this.reach || !spot.notes.includes(note)) return
      if (this.played[i]?.off.has(note)) return
      const best = this.spots[wanted]
      if (best === undefined || off < Math.abs(at - best.atMs)) wanted = i
    })
    if (wanted >= 0) {
      this.played[wanted]?.off.set(note, at - (this.spots[wanted]?.atMs ?? 0))
      return
    }
    const wrong = this.played[nearest]?.wrong
    if (wrong !== undefined && !wrong.includes(note)) wrong.push(note)
  }

  get state(): BeatState {
    const hit = new Set<number>()
    const missed = new Set<number>()
    let entered = -1
    this.spots.forEach((spot, i) => {
      const { off } = this.played[i] ?? { off: new Map<number, number>() }
      if (spot.notes.every((note) => off.has(note))) hit.add(i)
      else if (this.now > spot.atMs + this.reach) missed.add(i)
      if (this.now >= spot.atMs) entered = i
    })
    const position = Math.max(0, entered)
    const wrong = this.played[position]?.wrong ?? []
    const last = this.spots[this.spots.length - 1]
    return {
      position,
      entered,
      hit,
      missed,
      wrong: [...wrong],
      slips: wrong.length > 0 ? 1 : 0,
      done: last === undefined || this.now > last.atMs + this.reach,
    }
  }

  get results(): BeatSpot[] {
    return this.spots.map((spot, i) => {
      const { off, wrong } = this.played[i] ?? { off: new Map(), wrong: [] }
      const offs: number[] = [...off.values()]
      return {
        offMs:
          offs.length === 0
            ? null
            : offs.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)),
        missing: spot.notes.filter((note) => !off.has(note)),
        wrong: [...wrong],
      }
    })
  }
}
