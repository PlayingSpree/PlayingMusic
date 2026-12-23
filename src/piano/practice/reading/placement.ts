// Finding a level and moving between them (PIANO.md §6.8). Pure.

import type { ComboGrade } from '../stats'
import { MAX_READING_LEVEL, MIN_READING_LEVEL } from './levels'

// ——— Find my level ———

export const PLACEMENT_PAGES = 5
export const PLACEMENT_BARS = 4
export const PLACEMENT_START = 4
// How far the next page moves, after each one: big steps first.
const STEPS = [3, 2, 1, 1]

export type PlacementOutcome = 'read' | 'so-so' | 'hard'

export function placementOutcome(grade: ComboGrade): PlacementOutcome {
  if (grade === 'S' || grade === 'A' || grade === 'B') return 'read'
  return grade === 'C' ? 'so-so' : 'hard'
}

const clamp = (level: number) =>
  Math.min(MAX_READING_LEVEL, Math.max(MIN_READING_LEVEL, level))

// The level after `done` pages, the last of them at `level`: the next page's,
// or once all are read, the player's.
export function placeNext(
  level: number,
  outcome: PlacementOutcome,
  done: number,
): number {
  if (outcome === 'so-so') return level
  if (done >= PLACEMENT_PAGES) {
    return outcome === 'read' ? level : clamp(level - 1)
  }
  const step = STEPS[done - 1] ?? 1
  return clamp(level + (outcome === 'read' ? step : -step))
}

// ——— Moving up or down ———

// How many of the last pages at a level are kept, and how many of them have to
// agree before a move is offered.
export const RECENT_PAGES = 5
const AGREE = 4

export type LevelOffer = 'up' | 'down' | null

export function levelOffer(
  level: number,
  recent: readonly ComboGrade[],
): LevelOffer {
  const last = recent.slice(-RECENT_PAGES)
  const good = last.filter((g) => g === 'S' || g === 'A' || g === 'B').length
  const bad = last.filter((g) => g === 'D' || g === 'F').length
  if (good >= AGREE && level < MAX_READING_LEVEL) return 'up'
  if (bad >= AGREE && level > MIN_READING_LEVEL) return 'down'
  return null
}
