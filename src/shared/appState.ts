// What belongs to neither side (DESIGN.md §3, §4): the daily goal and which
// part of Home is open. Pure TS over an injected KeyValueStore.

import { DATE_KEY_PATTERN } from './days'
import { parseJson, type KeyValueStore } from './kv'

export const APP_STATE_KEY = 'playingmusic:app'
export const APP_STATE_VERSION = 1

// The keys the two separate apps saved under, on the same origin. Read once,
// never written (§4).
export const PLAYINGCHORD_KEY = 'playingchord:state'
export const PLAYINGMELODIES_KEY = 'playingmelodies:state'

export const DEFAULT_GOAL_MINUTES = 10
export const MAX_GOAL_MINUTES = 1_440 // one full day

// Home's switch is Chords | Scales | Melodies (§2). Which of the first two is
// open is the piano side's own state, so only piano or melodies is kept here.
export type Part = 'piano' | 'melodies'

export interface AppState {
  version: typeof APP_STATE_VERSION
  goalMinutes: number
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

export function sanitizeAppState(value: unknown): AppState {
  const raw = asRecord(value)
  return {
    version: APP_STATE_VERSION,
    goalMinutes: sanitizeGoalMinutes(raw.goalMinutes) ?? DEFAULT_GOAL_MINUTES,
    part: raw.part === 'piano' || raw.part === 'melodies' ? raw.part : null,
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
    part: null,
  }
}

export function loadAppState(kv: KeyValueStore): AppState {
  const saved = kv.get(APP_STATE_KEY)
  if (saved !== null) return sanitizeAppState(parseJson(saved))
  return firstAppState(
    parseJson(kv.get(PLAYINGCHORD_KEY)),
    parseJson(kv.get(PLAYINGMELODIES_KEY)),
  )
}
