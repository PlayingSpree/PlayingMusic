import {
  formatSpelling,
  getBuiltInVoicingRule,
  getChordType,
  matches,
  MAJOR_SCALE_SEMITONES,
  pitchClass,
  type Chord,
  type ChordTypeId,
  type NoteSpelling,
  type OwnProgression,
  type PitchClass,
} from '../theory'
import type { Rng } from './generator'
import { DIATONIC_QUALITIES, poolChords, type ChordPool } from './presets'
import { sanitizeSongTempoBpm, type PracticeSettings } from './settings'
import { songChordsInKey, songInKey, type SongInKey } from './songProgressions'

// Song mode (PIANO.md §6.5): a real progression in a key, or a short one drawn
// from the active preset's chord pool, looped against a metronome. Where the
// §6.2 lifecycle is self-paced (the machine waits for the player), this engine is
// clock-paced — the bar boundary judges and the music moves on whether the
// chord landed or not. No arming, no stall timer, no retry, no hint
// escalation.

export const SONG_BEATS_PER_BAR = 4
export const SONG_LOOPS_PER_PHRASE = 4
// A progression longer than SONG_SHORT_BARS goes round fewer times, so a 12-bar
// blues doesn't hold one key for over three minutes.
// One longer than SONG_LONG_BARS is a song's length, and goes round once.
export const SONG_LOOPS_PER_LONG_PHRASE = 2
const SONG_SHORT_BARS = 4
const SONG_LONG_BARS = 16

export function loopsPerPhrase(bars: number): number {
  if (bars > SONG_LONG_BARS) return 1
  return bars > SONG_SHORT_BARS
    ? SONG_LOOPS_PER_LONG_PHRASE
    : SONG_LOOPS_PER_PHRASE
}

// One chord of a progression: its root and quality, plus the diatonic
// degree (0 = I … 6 = vii°, though vii° is never generated) when it came
// from a diatonic pool — null for every other pool (no Roman numeral).
export interface SongChord {
  degree: number | null
  root: PitchClass
  typeId: ChordTypeId
  // A real progression's chord: named and numbered by its key (§3.5).
  named?: { root: NoteSpelling; numeral: string }
}

const sameChord = (a: SongChord, b: SongChord): boolean =>
  a.root === b.root && a.typeId === b.typeId

// Per-chord hit tally across one phrase's loops, shown during the next
// count-in (§6.5 phrase summary). A chord that comes back has one tally, over
// all its bars.
export interface PhraseChordSummary {
  chord: SongChord
  hits: number
  loops: number // bars it was asked for
}

export interface SongState {
  progression: readonly SongChord[]
  // The real progression and its key; null for random chords.
  inKey: SongInKey | null
  // True during the one-bar count-in that precedes every progression.
  countingIn: boolean
  loops: number // times round in this phrase
  loopIndex: number // 0..loops-1
  barIndex: number // 0..progression.length-1 (0 during count-in)
  // Monotonic beat counter since start() — lets the app edge dedupe
  // metronome ticks and retrigger the chip pulse.
  beat: number
  beatInBar: number // 0..SONG_BEATS_PER_BAR-1; 0 is the accented beat
  // Current loop's per-bar results, stamped at each bar's END (§6.5: the
  // chip is stamped "as its bar completes"); null = not yet finished.
  results: readonly (boolean | null)[]
  // Increments the moment a change first matches — the ✔-chime trigger; the
  // visual stamp still waits for the bar boundary. A bar that keeps the chord
  // before it doesn't count.
  hitCount: number
  // Previous phrase's tallies; non-null only during a count-in that follows
  // a completed phrase.
  phraseSummary: readonly PhraseChordSummary[] | null
}

export interface SongEngineHost {
  // Read fresh at every beat/judgment: tempo applies from the next beat,
  // chord count from the next progression, match toggles immediately.
  settings(): PracticeSettings
  // The player's own progressions, read as each phrase starts.
  ownProgressions?(): readonly OwnProgression[]
  now(): number
  rng: Rng
  onState(state: SongState): void
  // A judged bar that changed the chord ended — the store records the
  // per-combo stat here. Keeping a chord isn't recorded (§6.5).
  onBarResult(chord: SongChord, hit: boolean): void
  // A phrase was played through; the next one reads the settings after this.
  onPhraseEnd?(inKey: SongInKey | null): void
}

const ROMAN_NUMERALS = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'] as const

export function romanNumeral(degree: number): string {
  return ROMAN_NUMERALS[degree] ?? ''
}

// Compact chip suffix per chord quality (§7: "C — G — Am — F"). Exhaustive
// over ChordTypeId so adding a chord type forces a suffix choice.
const CHIP_SUFFIX: Record<ChordTypeId, string> = {
  maj: '',
  min: 'm',
  dim: '°',
  aug: '+',
  sus2: 'sus2',
  sus4: 'sus4',
  maj6: '6',
  min6: 'm6',
  add9: 'add9',
  maj7: 'maj7',
  min7: 'm7',
  dom7: '7',
  dim7: '°7',
  m7b5: 'm7♭5',
  maj9: 'maj9',
  min9: 'm9',
  dom9: '9',
  dom11: '11',
  dom13: '13',
}

export function songChordLabel(
  spelling: NoteSpelling,
  typeId: ChordTypeId,
): string {
  return `${formatSpelling(spelling)}${CHIP_SUFFIX[typeId]}`
}

function songChordAt(key: PitchClass, degree: number): SongChord {
  return {
    degree,
    root: pitchClass(key + (MAJOR_SCALE_SEMITONES[degree] ?? 0)),
    typeId: DIATONIC_QUALITIES[degree] ?? 'maj',
  }
}

// §6.5 progression generation, from the active preset's chord pool. No
// repeated chord, length clamped to 2–4 and to the pool's distinct chords.
// A diatonic pool keeps its musical shape — always starts on I, excludes
// vii°; every other pool draws uniform-random.
export function buildProgression(
  pool: ChordPool,
  chordCount: number,
  rng: Rng = Math.random,
): SongChord[] {
  const count = Math.min(Math.max(Math.round(chordCount), 2), 4)
  if (pool.kind === 'diatonic') {
    const candidates = [1, 2, 3, 4, 5] // ii iii IV V vi
    const chords = [songChordAt(pool.key, 0)]
    while (chords.length < count) {
      const index = Math.min(
        Math.floor(rng() * candidates.length),
        candidates.length - 1,
      )
      const degree = candidates.splice(index, 1)[0]
      if (degree !== undefined) chords.push(songChordAt(pool.key, degree))
    }
    return chords
  }
  // Distinct (root, quality) pairs — an explicit pool may list duplicates.
  const seen = new Set<string>()
  const candidates: SongChord[] = []
  for (const { root, typeId } of poolChords(pool)) {
    const key = `${root}:${typeId}`
    if (!seen.has(key)) {
      seen.add(key)
      candidates.push({ degree: null, root, typeId })
    }
  }
  const chords: SongChord[] = []
  while (chords.length < count && candidates.length > 0) {
    const index = Math.min(
      Math.floor(rng() * candidates.length),
      candidates.length - 1,
    )
    const chord = candidates.splice(index, 1)[0]
    if (chord !== undefined) chords.push(chord)
  }
  return chords
}

// The clock. Beats are scheduled against absolute timestamps
// (nextBeatAt += interval, not now + interval) so setTimeout lateness never
// accumulates as drift. Judging: a bar is a hit if at any moment during it
// the held notes satisfy the chord under the `any` rule — evaluated at the
// bar-boundary tick (legato: notes still down from the previous bar count)
// and on every held-set change within the bar.
export class SongEngine {
  private readonly host: SongEngineHost
  private readonly anyRule = getBuiltInVoicingRule('any')

  private pool: ChordPool = { kind: 'diatonic', key: 0 }
  private inKey: SongInKey | null = null
  private progression: SongChord[] = []
  private countingIn = true
  private loopIndex = 0
  private barIndex = 0
  private beat = -1
  private beatInBar = -1
  private results: (boolean | null)[] = []
  private hitsPerChord: number[] = []
  private hitCount = 0
  private currentBarHit = false
  private phraseSummary: PhraseChordSummary[] | null = null

  private held: ReadonlySet<number> = new Set()
  private timer: ReturnType<typeof setTimeout> | null = null
  private nextBeatAt = 0

  constructor(host: SongEngineHost) {
    this.host = host
  }

  get state(): SongState {
    return {
      // Emitted by reference on purpose: the array is replaced wholesale per
      // progression, never mutated, so consumers can use identity to detect
      // a new progression.
      progression: this.progression,
      inKey: this.inKey,
      countingIn: this.countingIn,
      loops: this.loops,
      loopIndex: this.loopIndex,
      barIndex: this.barIndex,
      beat: this.beat,
      beatInBar: this.beatInBar,
      results: [...this.results],
      hitCount: this.hitCount,
      phraseSummary:
        this.phraseSummary === null ? null : [...this.phraseSummary],
    }
  }

  private get loops(): number {
    return loopsPerPhrase(this.progression.length)
  }

  // Begin (or restart) on this pool: fresh progression, count-in, beat 0 now.
  start(pool: ChordPool): void {
    this.stop()
    this.pool = pool
    this.hitCount = 0
    this.beat = -1
    this.restartPhrase(null)
  }

  // A pool change mid-song (preset or key switch, a library edit) rebuilds
  // the progression and counts in again; the in-flight bar is abandoned
  // silently, nothing recorded.
  setPool(pool: ChordPool): void {
    if (this.timer === null) return
    this.pool = pool
    this.restartPhrase(null)
  }

  heldChange(held: ReadonlySet<number>): void {
    this.held = held
    if (
      this.timer === null ||
      this.countingIn ||
      this.currentBarHit ||
      this.progression.length === 0
    ) {
      return
    }
    if (this.judgeHeld()) this.emit()
  }

  // Halt without recording — mode switch, pause, teardown. Held keys stay
  // tracked so a later start() judges legato correctly. No emission: the
  // caller owns whatever state replaces the song view.
  stop(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private restartPhrase(summary: PhraseChordSummary[] | null): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    const settings = this.host.settings()
    this.inKey = songInKey(settings, this.host.ownProgressions?.())
    this.progression =
      this.inKey === null
        ? buildProgression(this.pool, settings.songChordCount, this.host.rng)
        : songChordsInKey(this.inKey)
    this.countingIn = true
    this.loopIndex = 0
    this.barIndex = 0
    this.beatInBar = -1
    this.results = this.progression.map(() => null)
    this.hitsPerChord = this.progression.map(() => 0)
    this.currentBarHit = false
    this.phraseSummary = summary
    this.nextBeatAt = this.host.now()
    this.tick()
  }

  private tick(): void {
    this.timer = null
    this.beatInBar += 1
    if (this.beatInBar >= SONG_BEATS_PER_BAR) {
      this.beatInBar = 0
      this.advanceBar()
      // A phrase rollover restarted the clock via restartPhrase(), which
      // already ticked beat 0 of the new count-in and rescheduled — a live
      // timer here means this tick's work is done.
      if (this.timer !== null) return
    }
    this.beat += 1
    this.emit()
    this.scheduleNextBeat()
  }

  private advanceBar(): void {
    if (this.countingIn) {
      // Count-in over — bar 0 of loop 0 starts on this beat.
      this.countingIn = false
      this.phraseSummary = null
      this.beginBar()
      return
    }
    this.finalizeBar()
    if (this.barIndex + 1 < this.progression.length) {
      this.barIndex += 1
    } else if (this.loopIndex + 1 < this.loops) {
      this.loopIndex += 1
      this.barIndex = 0
      this.results = this.progression.map(() => null)
    } else {
      // Phrase complete: tally, regenerate, count in again (§6.5). The beat
      // counter carries across phrases (only start() resets it).
      const summary = this.summarizePhrase()
      this.host.onPhraseEnd?.(this.inKey)
      this.restartPhrase(summary)
      return
    }
    this.beginBar()
  }

  private summarizePhrase(): PhraseChordSummary[] {
    const summary: PhraseChordSummary[] = []
    this.progression.forEach((chord, i) => {
      const hits = this.hitsPerChord[i] ?? 0
      const entry = summary.find((e) => sameChord(e.chord, chord))
      if (entry === undefined) {
        summary.push({ chord, hits, loops: this.loops })
      } else {
        entry.hits += hits
        entry.loops += this.loops
      }
    })
    return summary
  }

  // Does this bar ask for another chord than the bar before it? Coming round
  // again, the bar before the first is the last.
  private isChange(chord: SongChord): boolean {
    const before =
      this.barIndex === 0 && this.loopIndex > 0
        ? this.progression.at(-1)
        : this.progression[this.barIndex - 1]
    return before === undefined || !sameChord(before, chord)
  }

  private beginBar(): void {
    this.currentBarHit = false
    // Judge the already-held set immediately — legato changes count.
    this.judgeHeld()
  }

  private finalizeBar(): void {
    const chord = this.progression[this.barIndex]
    if (chord === undefined) return
    this.results[this.barIndex] = this.currentBarHit
    if (this.currentBarHit) {
      this.hitsPerChord[this.barIndex] =
        (this.hitsPerChord[this.barIndex] ?? 0) + 1
    }
    if (this.isChange(chord)) this.host.onBarResult(chord, this.currentBarHit)
  }

  private judgeHeld(): boolean {
    if (this.currentBarHit || this.held.size === 0) return false
    const songChord = this.progression[this.barIndex]
    if (songChord === undefined) return false
    const chord: Chord = {
      root: songChord.root,
      type: getChordType(songChord.typeId),
    }
    if (!matches(this.held, chord, this.anyRule, this.host.settings())) {
      return false
    }
    this.currentBarHit = true
    if (this.isChange(songChord)) this.hitCount += 1
    return true
  }

  private scheduleNextBeat(): void {
    const bpm = sanitizeSongTempoBpm(this.host.settings().songTempoBpm)
    this.nextBeatAt += 60_000 / bpm
    const delay = Math.max(0, this.nextBeatAt - this.host.now())
    this.timer = setTimeout(() => {
      // A little late, it catches up. A bar or more behind, the clock stood
      // still — the computer slept — and the bars it missed were never
      // playable: like a pause, count in again with nothing recorded.
      const behind = this.host.now() - this.nextBeatAt
      if (behind >= (SONG_BEATS_PER_BAR * 60_000) / bpm) {
        this.restartPhrase(null)
      } else {
        this.tick()
      }
    }, delay)
  }

  private emit(): void {
    this.host.onState(this.state)
  }
}
