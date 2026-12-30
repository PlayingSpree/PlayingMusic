// The routine's saved record (PIANO.md §6.13, §8): what the player is working on
// and whose turn the easy start was.

import {
  EASY_STARTS,
  EMPTY_ROUTINE,
  type EasyStart,
  type RoutineGoal,
  type RoutineRecord,
} from '../practice/routine'
import type { AppStorage } from './appStorage'

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

function sanitizeGoal(value: unknown): RoutineGoal | null {
  const { kind, id } = asRecord(value)
  if (kind === 'course') return { kind }
  if (kind === 'piece' && typeof id === 'string' && id !== '') {
    return { kind, id }
  }
  return null
}

export function sanitizeRoutine(value: unknown): RoutineRecord {
  const { goal, lastEasy, folded } = asRecord(value)
  return {
    goal: sanitizeGoal(goal),
    lastEasy: EASY_STARTS.find((easy) => easy === lastEasy) ?? null,
    folded: folded === true,
  }
}

export const emptyRoutine = (): RoutineRecord => EMPTY_ROUTINE

// Where the routine store keeps its record.
export class PersistedRoutine {
  private readonly storage: AppStorage

  constructor(storage: AppStorage) {
    this.storage = storage
  }

  get record(): RoutineRecord {
    return this.storage.state.routine
  }

  setGoal(goal: RoutineGoal): void {
    this.update({ goal, folded: false })
  }

  fold(folded: boolean): void {
    this.update({ folded })
  }

  tookTurn(lastEasy: EasyStart): void {
    this.update({ lastEasy })
  }

  private update(patch: Partial<RoutineRecord>): void {
    this.storage.update((state) => ({
      ...state,
      routine: { ...state.routine, ...patch },
    }))
  }
}
