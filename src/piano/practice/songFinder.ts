import {
  chordPitchClasses,
  getBuiltInVoicingRule,
  identifyChord,
  matches,
  pitchClass,
  requiredNoteCount,
} from '../theory'
import {
  EAR_BASS_MS,
  EAR_MAX_REPEATS,
  EAR_REPEAT_MS,
  EAR_SETTLE_MS,
  earNotes,
} from './ear'
import {
  barNotes,
  playedInKey,
  playedSong,
  SONG_BEAT_MS,
  type HiddenChord,
  type HiddenSong,
  type NumeralMixUp,
  type PlayedChord,
  type PlayedSong,
  type Sounding,
  type SongNote,
} from './hiddenSongs'
import type { PracticeSettings } from './settings'
import type { PromptOutcome } from './stats'

// Finding a song by ear (PIANO.md §6.7): it plays the hidden song, then waits
// for its chords one by one at the player's own pace. Ear's machine asks one
// chord over a given bass; here the bass has to be found too, so single keys
// are free, and the app answers them with the bass they are looking for.

// A key held alone this long is a try at the bass, not the first of a chord on
// its way down.
export const FIND_BASS_HOLD_MS = 200
// How long after the hands come off the app answers what was tried.
export const FIND_REPLY_MS = 500
// The miss that names the bass. The next one shows the chord, and so does this
// one when the bass was found already.
export const FIND_BASS_AFTER_MISSES = 2

const BASS_ALONE_MS = 1_000

export type FindPhase =
  // The app plays the song. Nothing is wrong while it does.
  | 'listening'
  // A chord is being looked for.
  | 'finding'
  // The keys have to come up first, to hear what comes through none of them.
  | 'lifting'
  // A wrong chord is still held.
  | 'missed'
  // The ✔.
  | 'found'
  // All found: the song plays with its names.
  | 'complete'

// What the last try was told.
export type FindNote =
  // A wrong chord; null when it is none the app knows.
  | { kind: 'played'; chord: PlayedChord | null }
  // Every key is right and one is missing.
  | { kind: 'more' }

export interface FindState {
  phase: FindPhase
  song: HiddenSong
  // The chord being looked for: everything before it is found.
  at: number
  sounding: Sounding
  bassKnown: boolean
  shown: boolean // the answer
  missCount: number
  note: FindNote | null
}

export interface SongFinderHost {
  settings(): PracticeSettings
  nextSong(): HiddenSong
  onState(state: FindState | null): void
  // Replaces whatever sounds; null is silence.
  onSound(notes: readonly SongNote[] | null): void
  onChord(chord: HiddenChord, outcome: PromptOutcome): void
  onMixUp(mixUp: NumeralMixUp): void
  // A song's last chord was found, this many of them not on the first try.
  onSongFound(missed: number): void
  // It has played through. False ends here, with no next song.
  onSongOver(): boolean
}

const ANY = getBuiltInVoicingRule('any')

export class SongFinder {
  private readonly host: SongFinderHost
  private song: HiddenSong | null = null
  // False while the session is left: keys are only kept track of.
  private running = false
  private phase: FindPhase = 'listening'
  private at = 0
  private sounding: Sounding = null
  private bassKnown = false
  private missCount = 0
  private shown = false
  private note: FindNote | null = null
  private missed = 0 // chords of this song
  private over = false // all of them found
  // The home chord sounds, and none of the song's yet.
  private atHome = false
  private repeats = 0
  private held: ReadonlySet<number> = new Set()
  // The most keys down at once since the hands were last off.
  private most = 0
  // Is the one key down the bass?
  private onBass = false
  private matched = false
  private judgeTimer: ReturnType<typeof setTimeout> | null = null
  // The next thing the app does by itself, and the lights of a song it plays.
  private nextTimer: ReturnType<typeof setTimeout> | null = null
  private lightTimers: ReturnType<typeof setTimeout>[] = []

  constructor(host: SongFinderHost) {
    this.host = host
  }

  get state(): FindState | null {
    const { song } = this
    if (song === null) return null
    const { phase, at, sounding, bassKnown, shown, missCount, note } = this
    return { phase, song, at, sounding, bassKnown, shown, missCount, note }
  }

  // A new song, or the unfinished one again, from where it was left.
  start(): void {
    this.running = true
    if (this.song === null) {
      this.nextSong()
      return
    }
    // Left on a ✔, that chord is done.
    if (this.phase === 'found' && !this.over) this.look(this.at + 1)
    this.repeats = 0
    this.whenOff(() => (this.over ? this.complete() : this.listen()))
  }

  // Silence, keeping the song for start().
  pause(): void {
    this.running = false
    this.clearTimers()
    this.matched = false
    this.host.onSound(null)
  }

  // The song is dropped with it.
  stop(): void {
    this.pause()
    this.song = null
    this.host.onState(null)
  }

  heldChange(held: ReadonlySet<number>): void {
    const grew = held.size > this.held.size
    this.held = held
    this.most = Math.max(this.most, held.size)
    const tried = this.most
    if (held.size === 0) this.most = 0
    if (this.song === null || !this.running) return
    switch (this.phase) {
      case 'lifting':
      case 'missed':
        if (held.size === 0) this.off()
        return
      case 'listening':
      case 'finding':
        this.judge(grew, tried)
        return
      case 'found':
      case 'complete':
        return
    }
  }

  // ---- what the app plays ---------------------------------------------------

  private nextSong(): void {
    this.song = this.host.nextSong()
    this.missed = 0
    this.over = false
    this.look(0)
    this.whenOff(() => this.listen())
  }

  // Turns to a chord, with nothing known of it yet.
  private look(at: number): void {
    this.at = at
    this.bassKnown = false
    this.missCount = 0
    this.shown = false
    this.note = null
    this.repeats = 0
  }

  private then: () => void = () => {}

  // Does it once no key is down.
  private whenOff(then: () => void): void {
    this.then = then
    if (this.held.size === 0) {
      then()
    } else {
      this.phase = 'lifting'
      this.emit()
    }
  }

  private off(): void {
    if (this.phase === 'missed') this.cue()
    else this.then()
  }

  // The home chord and the whole song, then the chord to find.
  private listen(): void {
    if (this.song === null) return
    this.phase = 'listening'
    this.play(playedSong(this.song, true), () => {
      this.phase = 'finding'
      if (this.held.size === 0) this.cue()
      else this.emit()
    })
  }

  private play({ notes, sounding, lengthMs }: PlayedSong, then: () => void) {
    this.clearTimers()
    this.sounding = null
    this.atHome = sounding[0]?.what === 'home'
    this.host.onSound(notes)
    this.lightTimers = sounding.map(({ atMs, what }) =>
      setTimeout(() => {
        this.sounding = what
        if (typeof what === 'number') this.atHome = false
        this.emit()
      }, atMs),
    )
    this.nextTimer = setTimeout(then, lengthMs)
    this.emit()
  }

  // The chord to find by itself, its bass first; in `context` after the chord
  // before it, since the way from one to the other is what tells it.
  private cue(context = false): void {
    const chord = this.song?.chords[this.at]
    if (this.song === null || chord === undefined) return
    this.clearTimers()
    this.phase = 'finding'
    this.sounding = null
    const before = this.song.chords[this.at - 1] ?? this.song.home
    const lead = context ? 4 * SONG_BEAT_MS : 0
    this.host.onSound([
      ...(context ? barNotes(before, 0) : []),
      ...earNotes({ notes: chord.notes, bassFirst: true }).map((note) => ({
        ...note,
        atMs: note.atMs + lead,
      })),
    ])
    this.emit()
    this.repeatAfter(lead + EAR_BASS_MS + EAR_REPEAT_MS)
  }

  // Left alone, it plays more each time: the chord after the one before it, then
  // the whole song.
  private repeatAfter(ms: number): void {
    if (this.repeats >= EAR_MAX_REPEATS) return
    this.nextTimer = setTimeout(() => {
      this.repeats += 1
      if (this.repeats % 2 === 1) this.cue(true)
      else this.listen()
    }, ms)
  }

  // The answer to a try that wasn't a whole chord: one key alone gets the bass
  // it was looking for, anything else the chord.
  private reply(tried: number): void {
    this.nextTimer = setTimeout(() => {
      const chord = this.song?.chords[this.at]
      if (chord === undefined) return
      if (tried > 1 || this.bassKnown) {
        this.cue()
        return
      }
      this.host.onSound([
        { midi: chord.bass, atMs: 0, durationMs: BASS_ALONE_MS },
      ])
      this.repeatAfter(EAR_REPEAT_MS)
    }, FIND_REPLY_MS)
  }

  // ---- what the player plays ------------------------------------------------

  private judge(grew: boolean, tried: number): void {
    const { held } = this
    const chord = this.song?.chords[this.at]
    if (chord === undefined) return
    const listening = this.phase === 'listening'
    if (this.judgeTimer !== null) clearTimeout(this.judgeTimer)
    this.judgeTimer = null
    if (!listening) this.clearTimers()
    this.repeats = 0
    // Lifting off a match that hadn't settled is how a short chord ends.
    if (this.matched && !grew) {
      this.correct(chord)
      return
    }
    this.matched = false
    if (held.size === 0) {
      if (tried === 1 && this.onBass) this.foundBass()
      if (!listening) this.reply(tried)
      return
    }
    // A new try, so what the last one was told is over.
    if (held.size === 1 && tried === 1 && this.note !== null) {
      this.note = null
      this.emit()
    }
    const settings = this.host.settings()
    // The song doubles its bass, so the player may, and an extra note is always
    // another chord. Home is named on screen, so playing it along is no answer to
    // a song that begins with it.
    if (
      !(listening && this.atHome) &&
      matches(held, chord.chord, ANY, {
        ...settings,
        allowOctaveDoubling: true,
        strictExtraNotes: true,
      })
    ) {
      this.matched = true
      this.judgeTimer = setTimeout(() => this.correct(chord), EAR_SETTLE_MS)
      return
    }
    const [first] = held
    this.onBass =
      held.size === 1 &&
      first !== undefined &&
      pitchClass(first) === pitchClass(chord.bass)
    // Walked onto from the key before it, it counts too.
    if (held.size === 1) {
      if (this.onBass) {
        this.judgeTimer = setTimeout(() => this.foundBass(), FIND_BASS_HOLD_MS)
      }
      return
    }
    // While the song plays the player is only trying things.
    if (listening) return
    const tones = chordPitchClasses(chord.chord)
    const inside = [...held].every((n) => tones.includes(pitchClass(n)))
    // A triad is an answer to a seventh chord too, though it has a note fewer.
    const whole =
      held.size >= requiredNoteCount(chord.chord, ANY) ||
      identifyChord(held) !== null
    if (held.size > 2 && (inside || whole)) {
      this.judgeTimer = setTimeout(
        () => (inside ? this.more() : this.miss(chord)),
        settings.judgmentDelayMs,
      )
    }
  }

  private foundBass(): void {
    if (this.bassKnown) return
    this.bassKnown = true
    this.emit()
  }

  private more(): void {
    this.note = { kind: 'more' }
    this.emit()
  }

  private miss(chord: HiddenChord): void {
    if (this.song === null) return
    const played = playedInKey(this.held, this.song)
    // With the answer on screen a wrong chord is a slip.
    if (played !== null && !this.shown) {
      this.host.onMixUp({ asked: chord.numeral, played: played.numeral })
    }
    this.missCount += 1
    if (this.missCount >= FIND_BASS_AFTER_MISSES) {
      this.shown = this.bassKnown || this.missCount > FIND_BASS_AFTER_MISSES
      this.bassKnown = true
    }
    this.note = { kind: 'played', chord: played }
    this.phase = 'missed'
    this.emit()
  }

  private correct(chord: HiddenChord): void {
    this.clearTimers()
    if (this.phase === 'listening') this.host.onSound(null)
    this.matched = false
    this.note = null
    this.sounding = null
    this.phase = 'found'
    if (this.missCount > 0) this.missed += 1
    this.host.onChord(chord, this.missCount > 0 ? 'missed' : 'first-try')
    this.over = this.at + 1 === this.song?.chords.length
    if (this.over) this.host.onSongFound(this.missed)
    this.nextTimer = setTimeout(() => {
      if (this.over) {
        this.whenOff(() => this.complete())
      } else {
        this.look(this.at + 1)
        this.whenOff(() => this.cue())
      }
    }, this.host.settings().autoAdvanceMs)
    this.emit()
  }

  private complete(): void {
    if (this.song === null) return
    this.phase = 'complete'
    this.play(playedSong(this.song, false), () => {
      this.song = null
      if (this.host.onSongOver()) this.nextSong()
    })
  }

  private clearTimers(): void {
    for (const timer of [
      this.judgeTimer,
      this.nextTimer,
      ...this.lightTimers,
    ]) {
      if (timer !== null) clearTimeout(timer)
    }
    this.judgeTimer = null
    this.nextTimer = null
    this.lightTimers = []
  }

  private emit(): void {
    this.host.onState(this.state)
  }
}
