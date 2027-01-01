// One pass through a piece to a beat that doesn't wait (PIANO.md §6.9): the
// follower, the clicks and the app's part, all on the clock of what is heard. A
// few of the sounds are set ahead at a time, so stopping stops them, and a frame
// that comes late moves nothing.

import { metronome } from '../audio/metronome'
import {
  BeatFollower,
  CLOCK_GAP_MS,
  type BeatState,
  type TimedNotes,
} from '../practice/beat'
import type { Click, TimedHold, TimedPiece } from '../practice/pieces'
import { OUT_OF_TIME_MS } from '../practice/tolerances'
import type { PlayedNote } from '../../shared/audio/notePlayer'
import { playNoteAt } from '../../shared/audio/playNotes'
import { soundClock, type SoundClock } from '../../shared/audio/soundClock'

export interface BeatSound {
  clock(): SoundClock
  // At a moment of that clock, in ms.
  click(kind: Click, at: number): void
  play(note: PlayedNote, at: number): void
  // Takes back the clicks still to come.
  cancel(): void
}

export const beatSound: BeatSound = {
  clock: () => soundClock(),
  click: (kind, at) => metronome.tickAt(kind, at / 1000),
  play: (note, at) => playNoteAt(note, at / 1000),
  cancel: () => metronome.cancel(),
}

// How far ahead sounds are set: more than a busy page takes between two frames.
const AHEAD_MS = 200
// One this late is left out rather than heard off the beat.
const TOO_LATE_MS = 60
// Moments this close are one, worked out two ways.
const SAME_MS = 0.01

interface Cue {
  atMs: number
  sound(at: number): void
}

export interface BeatMoment {
  atMs: number // from the first bar
  follow: BeatState
  count: number // the beat of the count-in; 0 once it is over
  over: boolean
}

export class BeatPass {
  private piece: TimedPiece
  private readonly sound: BeatSound
  private readonly follower: BeatFollower
  private readonly cues: readonly Cue[]
  // The pass after this one, which begins on this one's end, once some of its
  // sound has been set: its count-in, or its first notes without one.
  private following: { timed: TimedPiece; cues: readonly Cue[] } | null = null
  private clock: SoundClock | null = null
  private zero = 0 // when the first bar, or the loop, starts, on that clock
  private tickedAt = 0
  // The same on the page's clock: the one of the sound may stop in a sleep.
  private seenAt = 0
  private cue = 0
  private tailCue = 0
  private held: ReadonlySet<number>
  // How many of the piece's holds the player has gone on from, and when the last of
  // them was, in ms from the first bar.
  private released = 0
  private resumedAt = -Infinity

  // `before` is the pass it follows.
  constructor(
    timed: TimedPiece,
    sound: BeatSound,
    held: ReadonlySet<number>,
    before?: BeatPass,
  ) {
    this.piece = timed
    this.sound = sound
    this.held = new Set(held)
    this.follower = new BeatFollower(timed.spots, 0, held, {
      outOfTimeMs: OUT_OF_TIME_MS,
      late: before?.missedBefore(timed),
    })
    this.cues = this.cuesOf(timed)
  }

  // The notes that never came in this pass, by the time of the one after it.
  private missedBefore(next: TimedPiece): TimedNotes[] {
    const by = this.timed.endMs + next.leadMs
    return [...this.follower.state.missing].flatMap(([i, notes]) => {
      const spot = this.timed.spots[i]
      if (spot === undefined) return []
      return [{ atMs: (spot.rollEndsMs ?? spot.atMs) - by, notes }]
    })
  }

  private cuesOf(timed: TimedPiece, from = 0): Cue[] {
    const { sound } = this
    return [
      ...[...timed.countIn, ...timed.clicks].map(({ atMs, click }) => ({
        atMs: from + atMs,
        sound: (at: number) => sound.click(click, at),
      })),
      ...timed.sound.map((note) => ({
        atMs: from + note.atMs,
        sound: (at: number) => sound.play(note, at),
      })),
    ].toSorted((a, b) => a.atMs - b.atMs)
  }

  get timed(): TimedPiece {
    return this.piece
  }

  // The same pass, with another end to it.
  retime(timed: TimedPiece): void {
    this.piece = timed
    this.follower.retime(timed.spots)
  }

  // What follows this pass, when that can't be changed any more.
  get next(): TimedPiece | null {
    return this.following?.timed ?? null
  }

  // The hold to come, or the one being held.
  private get hold(): TimedHold | null {
    return this.timed.holds[this.released] ?? null
  }

  // A moment of the clock in ms from the first bar, which goes no further than a
  // hold.
  private since(now: number): number {
    return Math.min(now - this.zero, this.hold?.atMs ?? Infinity)
  }

  // Whether a key pressed now is none of this pass, though no frame has come to
  // say so.
  get isOver(): boolean {
    const now = this.now()
    if (now === null) return false
    const at = this.since(now)
    return this.overAt(at, this.follower.onTime(at))
  }

  private overAt(at: number, { done }: BeatState): boolean {
    return at >= this.timed.overMs && done
  }

  get state(): BeatState {
    return this.follower.state
  }

  get running(): boolean {
    return this.clock !== null
  }

  // Whether a key has gone down since the count-in.
  get touched(): boolean {
    return this.follower.pressedAt > -Infinity
  }

  // When the last key went down, in ms from the first bar.
  get pressedAt(): number {
    return this.follower.pressedAt
  }

  // The last spot whose time had come at the last key.
  get lastPlayed(): number {
    return this.timed.spots.findLastIndex(
      ({ atMs, reachMs = 0 }) => atMs - reachMs <= this.follower.pressedAt,
    )
  }

  readonly wrongAt = (spot: number): boolean => this.follower.slippedAt(spot)
  readonly wrongKeys = (spot: number): readonly number[] =>
    this.follower.wrongAt(spot)

  // Begins, from now or, given the pass before, from its end. That one sets the
  // first sounds of this one ahead, but not where its last note could still have
  // ended the loop; then what is too late is left out, and the rest is on the beat.
  start(before?: BeatPass): void {
    const clock = before?.clock ?? this.sound.clock()
    const lead = this.timed.leadMs
    this.clock = clock
    this.zero =
      (before ? before.zero + before.timed.endMs : clock.soonest()) + lead
    this.cue = before?.tailCue ?? 0
    this.tickedAt = clock.now()
    this.seenAt = performance.now()
    this.set()
  }

  // Keys that are no notes: before the start, and the one that starts it.
  ignore(held: ReadonlySet<number>): void {
    this.held = new Set(held)
    this.follower.onHeld(held, -Infinity)
  }

  // Null when the clock has been asleep, or its sound has stopped.
  onHeld(held: ReadonlySet<number>): BeatState | null {
    const now = this.now()
    if (now === null) return null
    const pressed = [...held].filter((key) => !this.held.has(key))
    this.held = new Set(held)
    this.goOn(pressed, now)
    return this.follower.onHeld(held, this.since(now))
  }

  // The player ends a hold with the note that comes after it, however long that
  // took them: this is its moment, and the beat goes on from here. It may come before
  // the hold is over as written, but not before what is held has been played.
  private goOn(pressed: readonly number[], now: number): void {
    const { hold } = this
    if (hold === null) return
    const { spot, atMs, fromMs } = hold
    const wanted = this.timed.spots[spot]?.notes ?? []
    if (!pressed.some((key) => wanted.includes(key))) return
    const at = now - this.zero
    const isPlayed = at >= fromMs && this.follower.settled(spot - 1, at)
    if (at < atMs && !isPlayed) return
    this.zero = now - atMs
    this.released++
    this.resumedAt = atMs
    this.set()
  }

  // `next` is the pass that follows this one, null if none does or it isn't known.
  tick(next: () => TimedPiece | null): BeatMoment | null {
    const now = this.now()
    if (now === null) return null
    this.tickedAt = now
    this.seenAt = performance.now()
    const at = this.since(now)
    // Whatever it is, the next pass has a sound right on the end of this one.
    const goesOn = this.hold === null
    if (this.following === null && goesOn && this.due(this.timed.endMs)) {
      const timed = next()
      const from = this.timed.endMs + (timed?.leadMs ?? 0)
      this.following = timed && { timed, cues: this.cuesOf(timed, from) }
    }
    this.set()
    const follow = this.follower.onTime(at)
    const counted = this.timed.countIn.findLast(
      ({ atMs, click }) => atMs <= at && click !== 'between',
    )
    return {
      atMs: at,
      follow,
      count: at < 0 ? ((counted ?? this.timed.countIn[0])?.count ?? 0) : 0,
      over: this.overAt(at, follow),
    }
  }

  private now(): number | null {
    const { clock } = this
    if (clock === null || !clock.runs()) return null
    const now = clock.now()
    const gap = Math.max(now - this.tickedAt, performance.now() - this.seenAt)
    return gap > CLOCK_GAP_MS ? null : now
  }

  private due(atMs: number): boolean {
    const { clock, zero } = this
    return clock !== null && zero + atMs < clock.soonest() + AHEAD_MS
  }

  private set(): void {
    this.cue = this.setFrom(this.cues, this.cue, this.hold?.atMs)
    if (this.following === null) return
    const { timed, cues } = this.following
    const [hold] = timed.holds
    const from = this.timed.endMs + timed.leadMs
    this.tailCue = this.setFrom(cues, this.tailCue, hold && from + hold.atMs)
  }

  // Nothing from a hold on, `until`, can be set before the player has gone on.
  private setFrom(
    cues: readonly Cue[],
    from: number,
    until = Infinity,
  ): number {
    const { clock, zero } = this
    let next = from
    for (
      let cue = cues[next];
      cue && cue.atMs < until - SAME_MS && this.due(cue.atMs);
      cue = cues[++next]
    ) {
      // What comes with the note that ended a hold couldn't be known ahead. It is
      // heard as soon as can be.
      const resumes = Math.abs(cue.atMs - this.resumedAt) < SAME_MS
      const soonest = resumes ? (clock?.soonest() ?? 0) : -Infinity
      const at = Math.max(zero + cue.atMs, soonest)
      if (clock?.sounds && at > clock.soonest() - TOO_LATE_MS) cue.sound(at)
    }
    return next
  }
}
