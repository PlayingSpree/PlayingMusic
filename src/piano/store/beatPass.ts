// One pass through a piece to a beat that doesn't wait (PIANO.md §6.9): the
// follower, the clicks and the app's part, all on the clock of what is heard. A
// few of the sounds are set ahead at a time, so stopping stops them, and a frame
// that comes late moves nothing.

import { metronome } from '../audio/metronome'
import { BeatFollower, CLOCK_GAP_MS, type BeatState } from '../practice/beat'
import type { Click, TimedClick, TimedPiece } from '../practice/pieces'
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

export class BeatPass {
  readonly timed: TimedPiece
  private readonly sound: BeatSound
  private readonly follower: BeatFollower
  private readonly cues: readonly Cue[]
  // The count-in of the pass after this one, which begins on this one's end.
  private readonly tail: readonly Cue[]
  private clock: SoundClock | null = null
  private zero = 0 // when the first bar starts, on that clock
  private tickedAt = 0
  // The same on the page's clock: the one of the sound may stop in a sleep.
  private seenAt = 0
  private cue = 0
  private tailCue = 0

  constructor(
    timed: TimedPiece,
    after: readonly TimedClick[],
    sound: BeatSound,
    held: ReadonlySet<number>,
  ) {
    this.timed = timed
    this.sound = sound
    this.follower = new BeatFollower(timed.spots, 0, held, {
      outOfTimeMs: OUT_OF_TIME_MS,
    })
    const clickCue = ({ atMs, click }: TimedClick, from = 0): Cue => ({
      atMs: from + atMs,
      sound: (at) => sound.click(click, at),
    })
    this.cues = [
      ...timed.countIn.map((click) => clickCue(click)),
      ...timed.clicks.map((click) => clickCue(click)),
      ...timed.sound.map((note) => ({
        atMs: note.atMs,
        sound: (at: number) => sound.play(note, at),
      })),
    ].toSorted((a, b) => a.atMs - b.atMs)
    const lead = -(after[0]?.atMs ?? 0)
    this.tail = after.map((click) => clickCue(click, timed.endMs + lead))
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

  // Counts in, from now or, given the pass before, from its end. That one's tail
  // isn't set where its last note could still have ended the loop; then the first
  // click is left out, and the others are on the beat.
  start(before?: BeatPass): void {
    const clock = before?.clock ?? this.sound.clock()
    const lead = -(this.timed.countIn[0]?.atMs ?? 0)
    this.clock = clock
    this.zero =
      (before ? before.zero + before.timed.endMs : clock.soonest()) + lead
    this.cue = before?.tailCue ?? 0
    this.tickedAt = clock.now()
    this.seenAt = performance.now()
    this.set(false)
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

  // `goesOn` is whether another pass follows this one.
  tick(goesOn: () => boolean): BeatMoment | null {
    const now = this.now()
    if (now === null) return null
    this.tickedAt = now
    this.seenAt = performance.now()
    const at = now - this.zero
    this.set(this.tailCue > 0 || (this.tailDue() && goesOn()))
    const follow = this.follower.onTime(at)
    const counted = this.timed.countIn.findLast(
      ({ atMs, click }) => atMs <= at && click !== 'between',
    )
    return {
      atMs: at,
      follow,
      count: at < 0 ? ((counted ?? this.timed.countIn[0])?.count ?? 0) : 0,
      over: at >= this.timed.endMs && follow.done,
    }
  }

  private now(): number | null {
    const { clock } = this
    if (clock === null || !clock.runs()) return null
    const now = clock.now()
    const gap = Math.max(now - this.tickedAt, performance.now() - this.seenAt)
    return gap > CLOCK_GAP_MS ? null : now
  }

  private tailDue(): boolean {
    const [first] = this.tail
    return first !== undefined && this.due(first)
  }

  private due({ atMs }: Cue): boolean {
    const { clock, zero } = this
    return clock !== null && zero + atMs < clock.soonest() + AHEAD_MS
  }

  private set(withTail: boolean): void {
    this.cue = this.setFrom(this.cues, this.cue)
    if (withTail) this.tailCue = this.setFrom(this.tail, this.tailCue)
  }

  private setFrom(cues: readonly Cue[], from: number): number {
    const { clock, zero } = this
    let next = from
    for (let cue = cues[next]; cue && this.due(cue); cue = cues[++next]) {
      const at = zero + cue.atMs
      if (clock?.sounds && at > clock.soonest() - TOO_LATE_MS) cue.sound(at)
    }
    return next
  }
}
