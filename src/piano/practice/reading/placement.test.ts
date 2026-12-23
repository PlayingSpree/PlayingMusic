import { describe, expect, it } from 'vitest'
import type { ComboGrade } from '../stats'
import { READING_LEVELS } from './levels'
import {
  levelOffer,
  placementOutcome,
  placeNext,
  PLACEMENT_PAGES,
  PLACEMENT_START,
} from './placement'

function place(grade: (level: number) => ComboGrade): number {
  let level = PLACEMENT_START
  for (let done = 1; done <= PLACEMENT_PAGES; done++) {
    level = placeNext(level, placementOutcome(grade(level)), done)
  }
  return level
}

describe('Find my level', () => {
  it('finds everyone’s hardest readable level', () => {
    for (const { level: best } of READING_LEVELS) {
      expect(place((level) => (level <= best ? 'A' : 'F'))).toBe(best)
    }
  })

  it('stays in the ladder, and holds where it is so-so', () => {
    expect(place(() => 'F')).toBe(1)
    expect(place(() => 'S')).toBe(10)
    expect(place(() => 'C')).toBe(PLACEMENT_START)
  })
})

describe('levelOffer', () => {
  it('asks once four of the last five agree', () => {
    expect(levelOffer(4, ['B', 'A', 'F', 'S', 'B'])).toBe('up')
    expect(levelOffer(4, ['A', 'A', 'A', 'A'])).toBe('up')
    expect(levelOffer(4, ['A', 'A', 'A'])).toBeNull()
    expect(levelOffer(4, ['B', 'A', 'C', 'F', 'B'])).toBeNull()
    expect(levelOffer(4, ['F', 'D', 'D', 'C', 'F'])).toBe('down')
    // Older pages have had their say.
    expect(levelOffer(4, ['S', 'S', 'S', 'S', 'C', 'C', 'C'])).toBeNull()
  })

  it('has nowhere to go past the ends', () => {
    expect(levelOffer(10, ['S', 'S', 'S', 'S'])).toBeNull()
    expect(levelOffer(1, ['F', 'F', 'F', 'F'])).toBeNull()
  })
})
