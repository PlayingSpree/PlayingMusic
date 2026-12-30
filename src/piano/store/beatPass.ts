// One pass through a piece to a beat that doesn't wait (PIANO.md §6.9): the
// follower, the clicks and the app's part, all on the clock of what is heard. A
// few of the sounds are set ahead at a time, so stopping stops them, and a frame
// that comes late moves nothing.

import { metronome } from '../audio/metronome'
import { BeatFollower, CLOCK_GAP_MS, type BeatState } from '../practice/beat'
import type { Click, TimedPiece } from '../practice/pieces'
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

// How long before its first bar a pass begins.
const leadOf = ({ countIn }: TimedPiece): number => -(countIn[0]?.atMs ?? 0)

export class BeatPass {
  private piece: TimedPiece
  private readonly sound: BeatSound
  private readonly follower: BeatFollower
  private readonly cues: readonly Cue[]
  // The pass after this one, which begins on this one's end, once some of its
  // sound has been set: its count-in, or its first notes without one.
  private following: { timed: TimedPiece; cues: readonly Cue[] } | null = null
  private clock: SoundClock | null = null
  private zero = 0 // when the first bar starts, on that clock
  private tickedAt = 0
  // The same on the page's clock: the one of the sound may stop in a sleep.
  private seenAt = 0
  private cue = 0
  private tailCue = 0

  constructor(timed: TimedPiece, sound: BeatSound, held: ReadonlySet<number>) {
    this.piece = timed
    this.sound = sound
    this.follower = new BeatFollower(timed.spots, 0, held, {
      outOfTimeMs: OUT_OF_TIME_MS,
    })
    this.cues = this.cuesOf(timed)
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

  // Whether a key pressed now is none of this pass, though no frame has come to
  // say so.
  get isOver(): boolean {
    const now = this.now()
    if (now === null) return false
    const at = now - this.zero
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

  // Begins, from now or, given the pass before, from its end. That one sets the
  // first sounds of this one ahead, but not where its last note could still have
  // ended the loop; then what is too late is left out, and the rest is on the beat.
  start(before?: BeatPass): void {
    const clock = before?.clock ?? this.sound.clock()
    const lead = leadOf(this.timed)
    this.clock = clock
    this.zero =
      (before ? before.zero + before.timed.endMs : clock.soonest()) + lead
    this.cue = before?.tailCue ?? 0
    this.tickedAt = clock.now()
    this.seenAt = performance.now()
    this.set()
  }

  // Keys that are no notes: before the start, and the one that starts it.
  hold(held: ReadonlySet<number>): void {
    this.follower.onHeld(held, -Infinity)
  }

  // Null when the clock has been asleep, or its sound has stopped.
  onHeld(held: ReadonlySet<number>): BeatState | null {
    const now = this.now()
    return now === null ? null : this.follower.onHeld(held, now - this.zero)
  }

  // `next` is the pass that follows this one, null if none does or it isn't known.
  tick(next: () => TimedPiece | null): BeatMoment | null {
    const now = this.now()
    if (now === null) return null
    this.tickedAt = now
    this.seenAt = performance.now()
    const at = now - this.zero
    // Whatever it is, the next pass has a sound right on the end of this one.
    if (this.following === null && this.due(this.timed.endMs)) {
      const timed = next()
      const from = this.timed.endMs + (timed ? leadOf(timed) : 0)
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
    this.cue = this.setFrom(this.cues, this.cue)
    this.tailCue = this.setFrom(this.following?.cues ?? [], this.tailCue)
  }

  private setFrom(cues: readonly Cue[], from: number): number {
    const { clock, zero } = this
    let next = from
    for (let cue = cues[next]; cue && this.due(cue.atMs); cue = cues[++next]) {
      const at = zero + cue.atMs
      if (clock?.sounds && at > clock.soonest() - TOO_LATE_MS) cue.sound(at)
    }
    return next
  }
}
