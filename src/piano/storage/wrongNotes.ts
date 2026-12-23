// The saved wrong notes (PIANO.md §6.4, §8). A field of the piano side's state
// added within v2: a save or backup without one reads as none.

import {
  isWrongNoteOf,
  MAX_WRONG_TIMES,
  parseWrongNotes,
  RIGHTS_TO_CLEAR,
  WRONG_NOTES_KEPT,
  type WrongCount,
  type WrongNotes,
  type WrongNotesSource,
} from '../practice'
import type { AppStorage } from './appStorage'

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCount = (value: unknown, min: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min

function sanitizeCounts(item: string, value: unknown): [string, WrongCount][] {
  if (!isObject(value)) return []
  return Object.entries(value)
    .flatMap(([key, count]): [string, WrongCount][] => {
      const wrong = parseWrongNotes(key)
      if (!wrong?.every((note) => isWrongNoteOf(item, note))) return []
      if (!isObject(count)) return []
      const { times, since } = count
      if (!isCount(times, 1) || !isCount(since, 0)) return []
      if (since >= RIGHTS_TO_CLEAR) return []
      return [[key, { times: Math.min(times, MAX_WRONG_TIMES), since }]]
    })
    .slice(-WRONG_NOTES_KEPT)
}

// A garbled count costs itself alone.
export function sanitizeWrongNotes(value: unknown): WrongNotes {
  if (!isObject(value)) return {}
  return Object.fromEntries(
    Object.entries(value).flatMap(([item, counts]) => {
      const kept = sanitizeCounts(item, counts)
      return kept.length > 0 ? [[item, Object.fromEntries(kept)]] : []
    }),
  )
}

export class PersistedWrongNotes implements WrongNotesSource {
  private readonly storage: AppStorage

  constructor(storage: AppStorage) {
    this.storage = storage
  }

  all(): WrongNotes {
    return this.storage.state.wrongNotes
  }

  save(wrongNotes: WrongNotes): void {
    this.storage.update((state) => ({ ...state, wrongNotes }))
  }
}

// Test double for stores that shouldn't touch the appStorage singleton.
export class InMemoryWrongNotes implements WrongNotesSource {
  private notes: WrongNotes = {}

  all(): WrongNotes {
    return this.notes
  }

  save(next: WrongNotes): void {
    this.notes = next
  }
}
