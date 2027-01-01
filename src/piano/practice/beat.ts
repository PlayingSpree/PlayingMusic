// Playing written music to a beat that doesn't wait (PIANO.md §6.8): every note
// has its moment, and a key pressed is matched to the earliest moment that wants
// it and is on the beat, or else the nearest. Like the follower, it knows only a
// list of notes. Reading's Keep the beat and Pieces' In time (§6.9) both play to
// it; a piece says more about each spot.

import { CLOCK_GAP_MS, MIN_REACH_MS, ON_BEAT_MS } from './tolerances'

export { CLOCK_GAP_MS, ON_BEAT_MS }

// Where the music is. It stands still until a key is pressed; then one bar is
// counted in.
export interface BeatClock {
  phase: 'ready' | 'counting' | 'playing'
  count: number // the beat of the count-in, from 1
}

export const READY: BeatClock = { phase: 'ready', count: 0 }

export interface TimedNotes {
  atMs: number // from the first downbeat
  notes: readonly number[]
  // How far from its moment a key still is this spot's; the follower's own
  // reach without it.
  reachMs?: number
  // A rolled chord's first key counts for it, and the others may come until here.
  rollEndsMs?: number
  // Keys that are no mistake here though they aren't asked for.
  free?: ReadonlySet<number>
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
  missing: ReadonlyMap<number, readonly number[]> // the keys of those missed
  // How far off those hit were, negative is early: the worst of a chord's notes,
  // but the first of a rolled one.
  offs: ReadonlyMap<number, number>
  wrong: readonly number[] // at the position
  slips: number
  done: boolean
}

export const isBeat = (state: object): state is BeatState => 'entered' in state

const worst = (offs: readonly number[]): number =>
  offs.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0)

interface Played {
  off: Map<number, number>
  wrong: number[]
}

export class BeatFollower {
  private spots: readonly TimedNotes[]
  private readonly reach: number
  private readonly played: Played[]
  private held: ReadonlySet<number>
  private readonly outOfTimeMs: number
  private late: readonly TimedNotes[]
  private now = -Infinity
  private pressed = -Infinity

  // `outOfTimeMs` is how far off a key is still taken for a note that never came:
  // the mistake is that one's, not one of the spot it landed on. `late` are notes
  // that never came before these, and have been counted already.
  constructor(
    spots: readonly TimedNotes[],
    beatMs: number,
    held: ReadonlySet<number> = new Set(),
    {
      outOfTimeMs = 0,
      late = [],
    }: { outOfTimeMs?: number; late?: readonly TimedNotes[] } = {},
  ) {
    this.spots = spots
    this.outOfTimeMs = outOfTimeMs
    this.late = late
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

  // The same spots, with other room around them.
  retime(spots: readonly TimedNotes[]): void {
    this.spots = spots
  }

  onTime(at: number): BeatState {
    this.now = Math.max(this.now, at)
    return this.state
  }

  // When a key last went down, the count-in left out.
  get pressedAt(): number {
    return this.pressed
  }

  // The wrong keys played at a spot.
  wrongAt(spot: number): readonly number[] {
    return this.played[spot]?.wrong ?? []
  }

  slippedAt(spot: number): boolean {
    return this.wrongAt(spot).length > 0
  }

  // Whether a spot has all its keys, or takes no more. So does one that isn't there.
  settled(spot: number, at: number): boolean {
    const notes = this.spots[spot]
    const played = this.played[spot]
    if (notes === undefined || played === undefined) return true
    return (
      notes.notes.every((note) => played.off.has(note)) ||
      at > this.closesAt(notes, spot)
    )
  }

  private reachOf(spot: TimedNotes): number {
    return spot.reachMs ?? this.reach
  }

  // From when on a spot takes no more keys.
  private closesAt(spot: TimedNotes, i: number): number {
    const end = spot.atMs + this.reachOf(spot)
    const begun = (this.played[i]?.off.size ?? 0) > 0
    return begun ? Math.max(end, spot.rollEndsMs ?? end) : end
  }

  private press(note: number, at: number): void {
    const first = this.spots[0]
    // Trying the keys during the count-in is nobody's mistake.
    if (first === undefined || at < first.atMs - this.reachOf(first)) return
    this.pressed = at
    let wanted = -1
    let onBeat = -1
    let nearest = 0
    this.spots.forEach((spot, i) => {
      const off = Math.abs(at - spot.atMs)
      if (off < Math.abs(at - (this.spots[nearest]?.atMs ?? 0))) nearest = i
      if (at < spot.atMs - this.reachOf(spot)) return
      if (at > this.closesAt(spot, i) || !spot.notes.includes(note)) return
      if (this.played[i]?.off.has(note)) return
      if (onBeat < 0 && off <= ON_BEAT_MS) onBeat = i
      const best = this.spots[wanted]
      if (best === undefined || off < Math.abs(at - best.atMs)) wanted = i
    })
    // On the beat for two that want it, the player is behind, not ahead: a
    // repeated note played steadily a little late is each its own (§6.8).
    if (onBeat >= 0) wanted = onBeat
    if (wanted >= 0) {
      this.played[wanted]?.off.set(note, at - (this.spots[wanted]?.atMs ?? 0))
      return
    }
    const free = [nearest, nearest + 1].some((i) =>
      this.spots[i]?.free?.has(note),
    )
    if (free) return
    const meant = this.meant(note, at, nearest)
    const isBehind = meant !== null && (this.spots[meant]?.atMs ?? 0) <= at
    if (!isBehind && this.wasLate(note, at)) return
    const wrong = this.played[meant ?? nearest]?.wrong
    if (wrong !== undefined && !wrong.includes(note)) wrong.push(note)
  }

  // Whether it is one that never came before these, which takes it only once.
  private wasLate(note: number, at: number): boolean {
    const spot = this.late.find(
      ({ atMs, rollEndsMs: end = atMs, notes }) =>
        at - end <= this.outOfTimeMs && notes.includes(note),
    )
    if (spot === undefined) return false
    const notes = spot.notes.filter((each) => each !== note)
    this.late = this.late.map((each) =>
      each === spot ? { ...spot, notes } : each,
    )
    return true
  }

  // The spot whose note this key was, played out of its time. One that went by
  // without it comes first: of two that want it the player is behind, not ahead.
  // And ahead only once the spot they are at has its keys, or the key was wrong
  // there.
  private meant(note: number, at: number, here: number): number | null {
    if (this.outOfTimeMs === 0) return null
    let meant: number | null = null
    let least = this.outOfTimeMs
    const open = this.spots[here]
    const lacking =
      open !== undefined &&
      Math.abs(at - open.atMs) <= this.reachOf(open) &&
      open.notes.some((key) => !this.played[here]?.off.has(key))
    this.spots.forEach((spot, i) => {
      if (spot.atMs > at && (lacking || meant !== null)) return
      const { atMs, rollEndsMs: end = atMs } = spot
      const off = at < atMs ? atMs - at : Math.max(0, at - end)
      if (off > least || !spot.notes.includes(note)) return
      if (this.played[i]?.off.has(note)) return
      meant = i
      least = off
    })
    return meant
  }

  get state(): BeatState {
    const hit = new Set<number>()
    const missed = new Set<number>()
    const missing = new Map<number, readonly number[]>()
    const offs = new Map<number, number>()
    let closed = -Infinity
    let entered = -1
    this.spots.forEach((spot, i) => {
      const { off } = this.played[i] ?? { off: new Map<number, number>() }
      if (spot.notes.every((note) => off.has(note))) {
        hit.add(i)
        const [first = 0] = off.values()
        const rolled = spot.rollEndsMs !== undefined
        offs.set(i, rolled ? first : worst([...off.values()]))
      } else if (this.now > this.closesAt(spot, i)) {
        missed.add(i)
        missing.set(
          i,
          spot.notes.filter((note) => !off.has(note)),
        )
      }
      closed = Math.max(closed, this.closesAt(spot, i))
      if (this.now >= spot.atMs) entered = i
    })
    const position = Math.max(0, entered)
    const wrong = this.played[position]?.wrong ?? []
    return {
      position,
      entered,
      hit,
      missed,
      missing,
      offs,
      wrong: [...wrong],
      slips: wrong.length > 0 ? 1 : 0,
      done: this.now > closed || this.spots.length === 0,
    }
  }

  get results(): BeatSpot[] {
    return this.spots.map((spot, i) => {
      const { off, wrong } = this.played[i] ?? { off: new Map(), wrong: [] }
      const offs: number[] = [...off.values()]
      return {
        offMs: offs.length === 0 ? null : worst(offs),
        missing: spot.notes.filter((note) => !off.has(note)),
        wrong: [...wrong],
      }
    })
  }
}
