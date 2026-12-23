// Songs by ear (PIANO.md §6.7): the hidden progressions, the steps they grow
// by, which one comes next, and how one sounds. Pure TS; songFinder.ts plays
// them and judges what comes back.

import {
  chordDisplayName,
  chordNumeral,
  chordPitchClasses,
  identifyChord,
  parseBars,
  pitchClass,
  progressionInKey,
  spellRoot,
  usualDegree,
  type Chord,
  type NoteSpelling,
  type PitchClass,
  type Progression,
} from '../theory'
import type { Rng } from './generator'
import { nextSongKey } from './songProgressions'
import type { PromptOutcome } from './stats'

// ---- the steps ------------------------------------------------------------

export interface SongStep {
  // What it adds, as the sheet's chips and the news of it say.
  adds: string
  // What its songs are made of, in full.
  chords: string
  mode: Progression['mode']
  // Four chords each, none twice running. Common ones only, since the repo is
  // public.
  songs: readonly string[]
}

export const SONG_STEPS: readonly SongStep[] = [
  {
    adds: 'I IV V',
    chords: 'I, IV and V',
    mode: 'major',
    songs: [
      'I | IV | V | I',
      'I | V | IV | I',
      'I | IV | I | V',
      'I | V | I | IV',
      'I | IV | V | IV',
      'I | V | IV | V',
      'IV | I | V | I',
      'V | IV | I | V',
    ],
  },
  {
    adds: 'vi',
    chords: 'I, IV, V and vi',
    mode: 'major',
    songs: [
      'I | V | vi | IV',
      'I | vi | IV | V',
      'vi | IV | I | V',
      'I | IV | vi | V',
      'IV | I | V | vi',
      'I | vi | V | IV',
      'vi | V | IV | V',
      'IV | V | vi | I',
    ],
  },
  {
    adds: 'ii and iii',
    chords: 'I to vi',
    mode: 'major',
    songs: [
      'I | vi | ii | V',
      'I | ii | IV | V',
      'ii | IV | I | V',
      'I | iii | IV | V',
      'I | iii | vi | IV',
      'IV | iii | ii | I',
      'vi | ii | V | I',
      'I | IV | ii | V',
      'I | ii | iii | IV',
    ],
  },
  {
    adds: 'minor keys',
    chords: 'i, iv, V, ♭III, ♭VI and ♭VII',
    mode: 'minor',
    songs: [
      'i | ♭VI | ♭III | ♭VII',
      'i | ♭VII | ♭VI | V',
      'i | iv | V | i',
      'i | ♭VI | iv | V',
      'i | ♭VII | ♭VI | ♭VII',
      'i | iv | ♭VII | ♭III',
      'i | ♭III | ♭VII | iv',
      '♭VI | ♭VII | i | V',
    ],
  },
  {
    adds: 'sevenths',
    chords: 'seventh chords',
    mode: 'major',
    songs: [
      'ii7 | V7 | Imaj7 | vi7',
      'Imaj7 | vi7 | ii7 | V7',
      'Imaj7 | IVmaj7 | ii7 | V7',
      'iii7 | vi7 | ii7 | V7',
      'ii7 | V7 | Imaj7 | IVmaj7',
      'vi7 | ii7 | V7 | Imaj7',
      'Imaj7 | ii7 | iii7 | IVmaj7',
      'I7 | IV7 | I7 | V7',
    ],
  },
]

// The next step opens once this many songs in a row at the last one had at most
// this many chords that took more than one try: 16 of 20 heard first try.
export const STEP_UP_SONGS = 5
export const STEP_UP_MISSED = 4

// Long enough in a key to use what the first song taught of it, short enough
// that a chord is known by its place in the key and not by its pitch.
export const SONGS_IN_A_KEY = 2

// How many chords back a numeral's results count, and how many songs back one
// may not return.
const HEARD_WINDOW = 10
const NOT_AGAIN = 3

// ---- the saved record -----------------------------------------------------

// What the songs are dealt by (§8). Saved, so tomorrow goes on from here.
export interface SongsByEar {
  step: number // an index into SONG_STEPS: the newest one in play
  key: PitchClass
  // The last songs at this step: how many chords of each were missed.
  recent: readonly number[]
  // The last results of each numeral, oldest first.
  heard: Readonly<Record<string, readonly PromptOutcome[]>>
}

export function emptySongsByEar(): SongsByEar {
  return { step: 0, key: 0, recent: [], heard: {} }
}

export function withHeard(
  record: SongsByEar,
  numeral: string,
  outcome: PromptOutcome,
): SongsByEar {
  const before = record.heard[numeral] ?? []
  return {
    ...record,
    heard: {
      ...record.heard,
      [numeral]: [...before, outcome].slice(-HEARD_WINDOW),
    },
  }
}

// Another step, picked or opened, starts the count of its songs over.
export function atStep(record: SongsByEar, step: number): SongsByEar {
  return step === record.step ? record : { ...record, step, recent: [] }
}

// A song was played to its end with this many chords missed. Opens the next step
// when the last ones went well; never closes one.
export function withSong(record: SongsByEar, missed: number): SongsByEar {
  const recent = [...record.recent, missed].slice(-STEP_UP_SONGS)
  const ready =
    recent.length === STEP_UP_SONGS &&
    recent.reduce((sum, n) => sum + n, 0) <= STEP_UP_MISSED &&
    record.step < SONG_STEPS.length - 1
  return ready ? atStep(record, record.step + 1) : { ...record, recent }
}

export function inNextKey(record: SongsByEar): SongsByEar {
  return { ...record, key: nextSongKey(record.key) }
}

// ---- which song -----------------------------------------------------------

export interface HiddenChord {
  chord: Chord
  name: string // as the key names it: "A min"
  root: NoteSpelling
  numeral: string
  bass: number // as it sounds
  notes: readonly number[] // the bass and the chord over it
}

export interface HiddenSong {
  text: string // its numerals, which also tell it from the others
  mode: Progression['mode']
  key: PitchClass
  home: HiddenChord
  chords: readonly HiddenChord[]
}

function hiddenChords(
  text: string,
  mode: Progression['mode'],
  key: PitchClass,
): HiddenChord[] {
  const bars = parseBars(text)
  const numerals = bars.flat().map(chordNumeral)
  return progressionInKey({ bars, mode }, key)
    .flat()
    .map(({ chord, root }, i) => {
      const notes = hiddenNotes(chord)
      return {
        chord,
        name: chordDisplayName(chord, root),
        root,
        numeral: numerals[i] ?? '',
        bass: Math.min(...notes),
        notes,
      }
    })
}

export function hiddenSong(
  text: string,
  mode: Progression['mode'],
  key: PitchClass,
): HiddenSong {
  const [home] = hiddenChords(mode === 'major' ? 'I' : 'i', mode, key)
  if (home === undefined) throw new Error(`No home chord: ${mode}`)
  return { text, mode, key, home, chords: hiddenChords(text, mode, key) }
}

// How much more often a song comes for what was misheard in it: a chord missed
// every time makes it twice as likely.
function weightOf(text: string, heard: SongsByEar['heard']): number {
  return text
    .split(' | ')
    .map((numeral) => {
      const results = heard[numeral] ?? []
      const missed = results.filter((r) => r === 'missed').length
      return results.length === 0 ? 0 : missed / results.length
    })
    .reduce((sum, share) => sum + share, 1)
}

// The next song: half the time one of the newest step's, else one from before,
// and more often one with chords that go wrong. `last` are the songs dealt
// before it, which don't come straight back.
export function dealSong(
  record: SongsByEar,
  last: readonly string[],
  rng: Rng,
): HiddenSong {
  const { step, key, heard } = record
  const newest = step === 0 || rng() < 0.5
  const steps = newest
    ? SONG_STEPS.slice(step, step + 1)
    : SONG_STEPS.slice(0, step)
  const recent = last.slice(-NOT_AGAIN)
  const songs = steps
    .flatMap(({ songs, mode }) => songs.map((text) => ({ text, mode })))
    .filter(({ text }) => !recent.includes(text))
    .map((song) => ({ ...song, weight: weightOf(song.text, heard) }))
  let at = rng() * songs.reduce((sum, { weight }) => sum + weight, 0)
  const picked = songs.find(({ weight }) => (at -= weight) < 0) ?? songs.at(-1)
  if (picked === undefined) throw new Error(`No songs at step ${step}`)
  return hiddenSong(picked.text, picked.mode, key)
}

// ---- the sound ------------------------------------------------------------

// The bass has one place per note, C3–B3 as in Ear (§6.7).
const BASS_OCTAVE = 48
// The chord over it lies as near this as it can.
const UPPER_CENTER = 67

const meanOf = (notes: readonly number[]) =>
  notes.reduce((sum, n) => sum + n, 0) / notes.length

// A chord as the song plays it: the bass, and over it the inversion nearest one
// fixed spot, so every chord lies in the same band and none is told by its
// height. A seventh chord leaves its root to the bass.
export function hiddenNotes(chord: Chord): number[] {
  const tones = chordPitchClasses(chord)
  const upper = tones.length > 3 ? tones.slice(1) : tones
  const from = UPPER_CENTER - 12
  const inversions = Array.from({ length: 13 }, (_, i) => from + i)
    .filter((low) => upper.includes(pitchClass(low)))
    .map((low) =>
      upper.map((pc) => low + pitchClass(pc - low)).sort((a, b) => a - b),
    )
  const off = (notes: readonly number[]) =>
    Math.abs(meanOf(notes) - UPPER_CENTER)
  const nearest = inversions.reduce((a, b) => (off(b) < off(a) ? b : a))
  return [BASS_OCTAVE + chord.root, ...nearest]
}

// Four beats to a chord while the song plays: bass, chord, bass, chord. The
// bass stands alone on every other beat, since it is what has to be found.
export const SONG_BEAT_MS = 380
const BAR_MS = 4 * SONG_BEAT_MS

export interface SongNote {
  midi: number
  atMs: number
  durationMs: number
}

export function barNotes({ notes, bass }: HiddenChord, at: number): SongNote[] {
  const upper = notes.filter((midi) => midi !== bass)
  return [0, 2].flatMap((beat) => [
    { midi: bass, atMs: at + beat * SONG_BEAT_MS, durationMs: BAR_MS / 2 },
    ...upper.map((midi) => ({
      midi,
      atMs: at + (beat + 1) * SONG_BEAT_MS,
      durationMs: SONG_BEAT_MS,
    })),
  ])
}

// What is sounding from a moment on: the home chord, one of the song's by its
// index, or nothing.
export type Sounding = 'home' | number | null

export interface PlayedSong {
  notes: readonly SongNote[]
  sounding: readonly { atMs: number; what: Sounding }[]
  lengthMs: number
}

// The whole song in time, after its home chord or without it.
export function playedSong(song: HiddenSong, withHome: boolean): PlayedSong {
  const lead = withHome ? BAR_MS + 2 * SONG_BEAT_MS : 0
  const at = (index: number) => lead + index * BAR_MS
  const end = at(song.chords.length)
  return {
    notes: [
      ...(withHome ? barNotes(song.home, 0) : []),
      ...song.chords.flatMap((chord, index) => barNotes(chord, at(index))),
    ],
    sounding: [
      ...(withHome
        ? [
            { atMs: 0, what: 'home' as const },
            { atMs: BAR_MS, what: null },
          ]
        : []),
      ...song.chords.map((_, index) => ({ atMs: at(index), what: index })),
      { atMs: end, what: null },
    ],
    lengthMs: end + SONG_BEAT_MS,
  }
}

// ---- what was played ------------------------------------------------------

export interface PlayedChord {
  name: string
  numeral: string
}

// Every numeral the songs use, in the order the steps bring them.
const NUMERALS_USED = [
  ...new Set(
    SONG_STEPS.flatMap(({ songs }) =>
      songs.flatMap((text) => text.split(' | ')),
    ),
  ),
]

// A chord the player held, as the song's key names it, or null when it is none
// the app knows. Of two names for the same notes, the one the songs use: C E G A
// in C is vi7 and not I6.
export function playedInKey(
  held: ReadonlySet<number>,
  { key, mode }: Pick<HiddenSong, 'key' | 'mode'>,
): PlayedChord | null {
  const chord = identifyChord(held)
  if (chord === null) return null
  const pcs = [...new Set([...held].map(pitchClass))]
  const others = pcs.flatMap((low) => {
    const found = identifyChord(pcs.map((pc) => low + pitchClass(pc - low)))
    return found === null ? [] : [found]
  })
  const named = [chord, ...others].map(({ root, type }) => {
    const degree = usualDegree(root, key, mode)
    const numeral = chordNumeral({ root: degree, typeId: type.id })
    const [spelled] = progressionInKey(
      { bars: [[{ root: degree, typeId: type.id }]], mode },
      key,
    ).flat()
    return {
      numeral,
      name: chordDisplayName({ root, type }, spelled?.root ?? spellRoot(root)),
    }
  })
  return (
    named.find(({ numeral }) => NUMERALS_USED.includes(numeral)) ??
    named[0] ??
    null
  )
}

// ---- the session's results ------------------------------------------------

export interface HeardNumeral {
  numeral: string
  firstTry: number
  total: number
}

// One chord heard as another: `asked` is what the song played.
export interface NumeralMixUp {
  asked: string
  played: string
}

export interface NumeralMixUps extends NumeralMixUp {
  count: number
}

const MIX_UPS_SHOWN = 3

// First tries by numeral.
export function heardNumerals(
  results: readonly { numeral: string; outcome: PromptOutcome }[],
): HeardNumeral[] {
  return NUMERALS_USED.flatMap((numeral) => {
    const own = results.filter((r) => r.numeral === numeral)
    const firstTry = own.filter((r) => r.outcome === 'first-try').length
    return own.length === 0 ? [] : [{ numeral, firstTry, total: own.length }]
  })
}

// The mix-ups made most, one way round: IV taken for ii says the bass was
// missed, which ii taken for IV may not.
export function topNumeralMixUps(
  mixUps: readonly NumeralMixUp[],
): NumeralMixUps[] {
  const counts: NumeralMixUps[] = []
  for (const { asked, played } of mixUps) {
    const same = counts.find((m) => m.asked === asked && m.played === played)
    if (same === undefined) counts.push({ asked, played, count: 1 })
    else same.count += 1
  }
  return counts.sort((a, b) => b.count - a.count).slice(0, MIX_UPS_SHOWN)
}
