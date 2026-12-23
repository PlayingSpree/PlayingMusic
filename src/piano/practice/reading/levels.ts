// Reading's ten levels (PIANO.md §6.8), as data: what a page may hold and how
// often. The generator (page.ts) reads these and has no level of its own.
//
// Ranges are MIDI notes. They stay inside C2–C6, a 49-key keyboard.

import type { TimeSignature } from '../../theory'
import type { SkillId } from './skills'

export const LOWEST_NOTE = 36 // C2
export const HIGHEST_NOTE = 84 // C6
// The widest a hand is ever asked to stretch at once.
export const MAX_HAND_SPAN = 12

export const MIN_READING_LEVEL = 1
export const MAX_READING_LEVEL = 10

export interface ReadingKey {
  tonic: number // pitch class
  minor?: boolean
}

// A bar is filled from cells: the note lengths of one beat group, in ticks.
export interface RhythmCell {
  ticks: readonly number[]
  weight: number
}

export interface RhythmCells {
  half: readonly RhythmCell[] // half a 4/4 bar
  three: readonly RhythmCell[] // a whole 3/4 bar
  six: readonly RhythmCell[] // half a 6/8 bar
}

// What the left hand does under a melody.
export type LeftHandStyle =
  | 'held' // one note a bar
  | 'halves' // two notes a bar
  | 'pairs' // two notes at once
  | 'walking' // a line of its own
  | 'blocks' // three-note chords
  | 'broken' // the chord a note at a time

// What of a level's additions chance could leave off a page. The rest is sure
// from the level's own lists: its keys, hands and rhythms.
export interface LevelShows {
  skills: readonly SkillId[]
  // How far one hand's line has to reach, in steps from its lowest to its
  // highest note.
  span?: number
  // A note past the ledger line of middle C, which level 1 already has.
  outside?: true
}

export interface ReadingLevel {
  level: number
  bars: number
  // What this level adds, as Home words it.
  adds: string
  shows: LevelShows
  keys: readonly ReadingKey[]
  times: readonly TimeSignature[]
  // One hand all page, the hands taking turns, or both at once.
  hands: 'one' | 'turns' | 'together'
  // The melody stays inside a window this many steps wide: 5 is a five-finger
  // position, 8 an octave.
  window: number
  right: { low: number; high: number }
  left: { low: number; high: number }
  // How likely the melody moves by 0, 1, 2 … steps. A zero, or past the end,
  // never happens.
  moves: readonly number[]
  // Cells by the beat group they fill; `fresh` ones are what the level adds,
  // and every page has at least one.
  cells: RhythmCells
  fresh: RhythmCells
  leftHand: readonly LeftHandStyle[]
  // How often a longer melody note is thickened to two.
  doubles: number
  // Notes from outside the key: how often a passing one is raised, and whether
  // minor raises its seventh. Every page of such a level has at least one.
  accidentals: number
  // Below this many beats a minute, the grade drops a letter.
  slowPace: number
}

const FOUR: TimeSignature = { beats: 4, beatValue: 4 }
const THREE: TimeSignature = { beats: 3, beatValue: 4 }
const SIX: TimeSignature = { beats: 6, beatValue: 8 }

const cell = (weight: number, ...ticks: number[]): RhythmCell => ({
  weight,
  ticks,
})

const PLAIN: RhythmCells = {
  half: [cell(3, 12, 12), cell(2, 24)],
  three: [cell(3, 12, 12, 12), cell(2, 24, 12), cell(0.7, 12, 24)],
  six: [cell(3, 6, 6, 6), cell(2, 12, 6), cell(1.2, 18)],
}
const EIGHTHS: RhythmCells = {
  half: [cell(2, 6, 6, 12), cell(1.2, 12, 6, 6), cell(0.8, 6, 6, 6, 6)],
  three: [cell(2, 6, 6, 12, 12), cell(1.2, 12, 6, 6, 12), cell(1, 24, 6, 6)],
  six: [],
}
const DOTTED: RhythmCells = {
  half: [cell(2, 18, 6)],
  three: [cell(2, 18, 6, 12), cell(0.6, 12, 18, 6)],
  six: [],
}
const SIXTEENTHS: RhythmCells = {
  half: [
    cell(1.5, 3, 3, 3, 3, 12),
    cell(1.2, 6, 3, 3, 12),
    cell(0.8, 12, 9, 3),
  ],
  three: [cell(1.5, 3, 3, 3, 3, 12, 12), cell(1, 6, 3, 3, 12, 12)],
  six: [cell(1.5, 6, 3, 3, 6), cell(1, 3, 3, 6, 6)],
}
const NONE: RhythmCells = { half: [], three: [], six: [] }

const all = (...sets: RhythmCells[]): RhythmCells => ({
  half: sets.flatMap((s) => s.half),
  three: sets.flatMap((s) => s.three),
  six: sets.flatMap((s) => s.six),
})

const major = (...tonics: number[]): ReadingKey[] =>
  tonics.map((tonic) => ({ tonic }))
const minor = (...tonics: number[]): ReadingKey[] =>
  tonics.map((tonic) => ({ tonic, minor: true }))

const EASY_KEYS = major(0, 7, 5) // C G F
// A level that adds keys deals only the new ones; the next ones mix them in.
const ONE_SIGN = major(7, 5) // G F
const MINOR_OR_TWO_SIGNS = [...major(2, 10), ...minor(9, 4, 2, 11, 7)]
const TWO_KEYS = [...ONE_SIGN, ...MINOR_OR_TWO_SIGNS]
const THREE_SIGNS = [...major(9, 3), ...minor(6, 0)]
const THREE_KEYS = [...MINOR_OR_TWO_SIGNS, ...THREE_SIGNS]
const MANY_KEYS = [...major(4, 8, 11, 1), ...minor(1, 5, 10)]

export const READING_LEVELS: readonly ReadingLevel[] = [
  {
    level: 1,
    bars: 4,
    adds: 'One hand, five notes around C, steps only',
    shows: { skills: [] },
    keys: major(0),
    times: [FOUR],
    hands: 'one',
    window: 5,
    right: { low: 60, high: 67 },
    left: { low: 48, high: 55 },
    moves: [0.15, 1],
    cells: PLAIN,
    fresh: NONE,
    leftHand: [],
    doubles: 0,
    accidentals: 0,
    slowPace: 25,
  },
  {
    level: 2,
    bars: 8,
    adds: 'Small skips, positions on G and F, 3/4 time',
    shows: { skills: ['skips'] },
    keys: major(0),
    times: [FOUR, THREE],
    hands: 'one',
    window: 5,
    // Too narrow for the position on C, which level 1 had.
    right: { low: 62, high: 74 },
    left: { low: 41, high: 53 },
    moves: [0.15, 1, 0.55],
    cells: PLAIN,
    fresh: NONE,
    leftHand: [],
    doubles: 0,
    accidentals: 0,
    slowPace: 25,
  },
  {
    level: 3,
    bars: 8,
    adds: 'Both hands, taking turns',
    shows: { skills: [] },
    keys: major(0),
    times: [FOUR, THREE],
    hands: 'turns',
    window: 5,
    right: { low: 60, high: 74 },
    left: { low: 41, high: 55 },
    moves: [0.15, 1, 0.55],
    cells: PLAIN,
    fresh: NONE,
    leftHand: [],
    doubles: 0,
    accidentals: 0,
    slowPace: 25,
  },
  {
    level: 4,
    bars: 8,
    adds: 'Up to an octave, leaps, eighth notes, one ♯ or ♭',
    shows: { skills: ['leaps', 'signature', 'eighths'], span: 5 },
    keys: ONE_SIGN,
    times: [FOUR, THREE],
    hands: 'turns',
    window: 8,
    right: { low: 60, high: 77 },
    left: { low: 41, high: 59 },
    moves: [0.12, 1, 0.45, 0.3, 0.25, 0.1, 0, 0.08],
    cells: all(PLAIN, EIGHTHS),
    fresh: EIGHTHS,
    leftHand: [],
    doubles: 0,
    accidentals: 0,
    slowPace: 25,
  },
  {
    level: 5,
    bars: 8,
    adds: 'Hands together: a melody over held bass notes',
    shows: { skills: ['together'] },
    keys: EASY_KEYS,
    times: [FOUR, THREE],
    hands: 'together',
    window: 8,
    right: { low: 60, high: 77 },
    left: { low: 41, high: 59 },
    moves: [0.12, 1, 0.45, 0.25, 0.2, 0.05, 0, 0.05],
    cells: all(PLAIN, EIGHTHS),
    fresh: EIGHTHS,
    leftHand: ['held'],
    doubles: 0,
    accidentals: 0,
    slowPace: 25,
  },
  {
    level: 6,
    bars: 8,
    adds: 'Minor keys, two ♯ or ♭, first ledger lines',
    shows: { skills: [], outside: true },
    keys: MINOR_OR_TWO_SIGNS,
    times: [FOUR, THREE],
    hands: 'together',
    window: 9,
    right: { low: 57, high: 81 },
    left: { low: 40, high: 62 },
    moves: [0.12, 1, 0.5, 0.3, 0.2, 0.08, 0, 0.08],
    cells: all(PLAIN, EIGHTHS),
    fresh: EIGHTHS,
    leftHand: ['held', 'halves'],
    doubles: 0,
    accidentals: 0,
    slowPace: 25,
  },
  {
    level: 7,
    bars: 8,
    adds: 'Two-note chords, dotted rhythms',
    shows: { skills: ['chords', 'dotted'] },
    keys: TWO_KEYS,
    times: [FOUR, THREE],
    hands: 'together',
    window: 9,
    right: { low: 57, high: 81 },
    left: { low: 40, high: 62 },
    moves: [0.12, 1, 0.5, 0.3, 0.2, 0.08, 0, 0.08],
    cells: all(PLAIN, EIGHTHS, DOTTED),
    fresh: DOTTED,
    leftHand: ['pairs', 'halves'],
    doubles: 0.3,
    accidentals: 0,
    slowPace: 25,
  },
  {
    level: 8,
    bars: 8,
    adds: 'Accidentals, three ♯ or ♭, a moving left hand',
    shows: { skills: ['accidentals', 'signature'] },
    keys: THREE_SIGNS,
    times: [FOUR, THREE],
    hands: 'together',
    window: 9,
    right: { low: 57, high: 81 },
    left: { low: 40, high: 62 },
    moves: [0.12, 1, 0.5, 0.3, 0.2, 0.1, 0, 0.1],
    cells: all(PLAIN, EIGHTHS, DOTTED),
    fresh: EIGHTHS,
    leftHand: ['walking'],
    doubles: 0.2,
    accidentals: 0.2,
    slowPace: 25,
  },
  {
    level: 9,
    bars: 8,
    adds: 'Three-note chords, 6/8 time',
    shows: { skills: ['chords'] },
    keys: THREE_KEYS,
    times: [FOUR, SIX, SIX],
    hands: 'together',
    window: 10,
    right: { low: 57, high: 81 },
    left: { low: 40, high: 62 },
    moves: [0.12, 1, 0.5, 0.35, 0.25, 0.12, 0, 0.12],
    cells: all(PLAIN, EIGHTHS, DOTTED),
    fresh: EIGHTHS,
    leftHand: ['blocks'],
    doubles: 0.3,
    accidentals: 0.12,
    slowPace: 25,
  },
  {
    level: 10,
    bars: 8,
    adds: 'Four or more ♯ or ♭, sixteenth notes, broken chords, a wide range',
    shows: { skills: ['signature', 'sixteenths'], span: 8 },
    keys: MANY_KEYS,
    times: [FOUR, THREE, SIX],
    hands: 'together',
    window: 12,
    right: { low: 57, high: HIGHEST_NOTE },
    left: { low: LOWEST_NOTE, high: 62 },
    moves: [0.1, 1, 0.5, 0.4, 0.3, 0.15, 0, 0.15],
    cells: all(PLAIN, EIGHTHS, DOTTED, SIXTEENTHS),
    fresh: SIXTEENTHS,
    leftHand: ['broken'],
    doubles: 0.25,
    accidentals: 0.12,
    slowPace: 25,
  },
]

export function isReadingLevel(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_READING_LEVEL &&
    value <= MAX_READING_LEVEL
  )
}

export function readingLevel(level: number): ReadingLevel {
  const found = READING_LEVELS[level - 1]
  if (found === undefined) throw new Error(`No reading level ${level}`)
  return found
}
