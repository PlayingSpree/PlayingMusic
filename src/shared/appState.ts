// What belongs to neither side (DESIGN.md §2–§4): the daily goal, the note
// volume and which part of Home is open. Pure TS over an injected KeyValueStore.

import { DATE_KEY_PATTERN } from './days'
import { parseJson, type KeyValueStore } from './kv'

export const APP_STATE_KEY = 'playingmusic:app'
export const APP_STATE_VERSION = 1

// The keys the two separate apps saved under, on the same origin. Read once,
// never written (§4).
export const PLAYINGCHORD_KEY = 'playingchord:state'
export const PLAYINGMELODIES_KEY = 'playingmelodies:state'

// The melodies side's own key, read here only for the note volume it kept
// before 1.3.0.
export const MELODIES_STATE_KEY = 'playingmusic:melodies'

export const DEFAULT_GOAL_MINUTES = 10
export const MAX_GOAL_MINUTES = 1_440 // one full day
export const DEFAULT_NOTE_VOLUME = 0.8

// Home's switch is Chords | Scales | Reading | Course | Pieces | Melodies | Theory
// (§2). Which
// of the first two is open is the piano side's own state, so they are one part here.
export type Part =
  'piano' | 'reading' | 'course' | 'pieces' | 'melodies' | 'theory'

const PARTS: readonly unknown[] = [
  'piano',
  'reading',
  'course',
  'pieces',
  'melodies',
  'theory',
]

export interface AppState {
  version: typeof APP_STATE_VERSION
  goalMinutes: number
  // How loud the notes the app plays itself are, on either side (0–1).
  noteVolume: number
  // null until the player first picks one, so the default can depend on what
  // this browser can do (§2).
  part: Part | null
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

export function sanitizeGoalMinutes(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.min(MAX_GOAL_MINUTES, Math.max(1, Math.round(value)))
}

export function sanitizeNoteVolume(value: unknown): number | null {
  return typeof value === 'number' && value >= 0 && value <= 1 ? value : null
}

// The note volume a Melodies state or backup from before 1.3.0 carries. Later
// ones have none: it is the whole app's now.
export function previousNoteVolume(saved: unknown): number | null {
  return sanitizeNoteVolume(asRecord(asRecord(saved).settings).noteVolume)
}

export function sanitizeAppState(value: unknown): AppState {
  const raw = asRecord(value)
  return {
    version: APP_STATE_VERSION,
    goalMinutes: sanitizeGoalMinutes(raw.goalMinutes) ?? DEFAULT_GOAL_MINUTES,
    noteVolume: sanitizeNoteVolume(raw.noteVolume) ?? DEFAULT_NOTE_VOLUME,
    part: PARTS.includes(raw.part) ? (raw.part as Part) : null,
  }
}

export interface PreviousGoal {
  goal: number
  practiced: boolean
}

// One of the separate apps' saved goal, and whether it was ever practiced in.
export function previousGoal(
  saved: unknown,
  field: 'dailyGoalMinutes' | 'goalMinutes',
): PreviousGoal | null {
  const state = asRecord(saved)
  const goal = sanitizeGoalMinutes(asRecord(state.settings)[field])
  if (goal === null) return null
  const practiced = Object.keys(asRecord(state.dailyRecords)).some((key) =>
    DATE_KEY_PATTERN.test(key),
  )
  return { goal, practiced }
}

// The first launch takes over the separate apps' goals (§4). Where they
// differ the lower one wins: every day that met either goal alone still
// meets it with the minutes added up, so neither streak gets shorter. An app
// that was opened but never practiced in has no say while the other was.
export function firstAppState(chord: unknown, melodies: unknown): AppState {
  const goals = [
    previousGoal(chord, 'dailyGoalMinutes'),
    previousGoal(melodies, 'goalMinutes'),
  ].filter((entry) => entry !== null)
  const practiced = goals.filter((entry) => entry.practiced)
  const candidates = practiced.length > 0 ? practiced : goals
  return {
    version: APP_STATE_VERSION,
    goalMinutes:
      candidates.length > 0
        ? Math.min(...candidates.map((entry) => entry.goal))
        : DEFAULT_GOAL_MINUTES,
    noteVolume: previousNoteVolume(melodies) ?? DEFAULT_NOTE_VOLUME,
    part: null,
  }
}

export function loadAppState(kv: KeyValueStore): AppState {
  // The volume set in this app's Melodies wins over the separate app's.
  const melodiesVolume = previousNoteVolume(
    parseJson(kv.get(MELODIES_STATE_KEY)),
  )
  const saved = kv.get(APP_STATE_KEY)
  if (saved !== null) {
    const raw = asRecord(parseJson(saved))
    return sanitizeAppState({
      ...raw,
      noteVolume: sanitizeNoteVolume(raw.noteVolume) ?? melodiesVolume,
    })
  }
  const first = firstAppState(
    parseJson(kv.get(PLAYINGCHORD_KEY)),
    parseJson(kv.get(PLAYINGMELODIES_KEY)),
  )
  return melodiesVolume === null
    ? first
    : { ...first, noteVolume: melodiesVolume }
}
