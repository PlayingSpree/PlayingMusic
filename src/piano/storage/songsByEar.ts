// Where songs by ear stand (PIANO.md §6.7, §8): the step and key reached and how
// each numeral was heard lately. A field of the piano side's state added within
// v2, so a save or backup without one reads as never having played any.

import {
  emptySongsByEar,
  SONG_STEPS,
  STEP_UP_SONGS,
  type PromptOutcome,
  type SongsByEar,
} from '../practice'

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const isCount = (value: unknown, below: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < below

export function sanitizeSongsByEar(value: unknown): SongsByEar {
  const raw = asRecord(value)
  const empty = emptySongsByEar()
  const heard: Record<string, PromptOutcome[]> = {}
  for (const [numeral, results] of Object.entries(asRecord(raw.heard))) {
    if (!Array.isArray(results)) continue
    const kept = results.filter(
      (r): r is PromptOutcome => r === 'first-try' || r === 'missed',
    )
    if (kept.length > 0) heard[numeral] = kept
  }
  return {
    step: isCount(raw.step, SONG_STEPS.length) ? raw.step : empty.step,
    key: isCount(raw.key, 12) ? raw.key : empty.key,
    recent: Array.isArray(raw.recent)
      ? raw.recent.filter((n) => isCount(n, 100)).slice(-STEP_UP_SONGS)
      : empty.recent,
    heard,
  }
}
