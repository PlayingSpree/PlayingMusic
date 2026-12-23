import { describe, expect, it } from 'vitest'
import { InMemoryComboStats } from './stats'
import { comboKey, isScaleCombo, type Combo } from './combos'
import {
  AGAIN_AFTER,
  COLD_MISSES,
  KNOWN_WITHIN_MS,
  KnownFinder,
  knownItems,
  knownWithinMs,
} from './known'
import { createPoolResolver, type Pool } from './pool'
import { builtInPresets, builtInScalePresets, type Preset } from './presets'
import { poolChordKey, type PresetProgressRecord } from './progress'
import { BUILT_IN_VOICING_LIBRARY, type Hand } from '../theory'

const PRESETS: readonly Preset[] = [
  ...builtInPresets(0),
  ...builtInScalePresets(),
]

function poolOf(
  presetId: string,
  record: PresetProgressRecord | null = null,
  hands: readonly Hand[] = ['rh'],
): Pool {
  return createPoolResolver({
    presets: () => PRESETS,
    voicings: () => BUILT_IN_VOICING_LIBRARY,
    storedProgress: () => record,
    unlockByFifths: () => false,
    learningAtOnce: () => 3,
    stats: new InMemoryComboStats(),
    scaleHands: () => hands,
  })(presetId, 0)
}

// Plays through a pool as a player who knows these chords, slipping at the
// asks named. Returns what was asked, by chord key, and what was found.
function play(
  pool: Pool,
  knows: (chordKey: string, combo: Combo) => boolean,
  slips: readonly number[] = [],
) {
  const finder = new KnownFinder(pool.showable)
  const asked: string[] = []
  for (;;) {
    const combo = finder.current()
    if (combo === null) break
    const key = poolChordKey(combo)
    asked.push(key)
    expect(asked.length).toBeLessThan(500)
    finder.answer(knows(key, combo) && !slips.includes(asked.length - 1))
  }
  return { asked, known: [...finder.known] }
}

const all = () => true
const none = () => false
const WHITE_ROOTS = ['0', '2', '4', '5', '7', '9']

describe('knownItems (§5.5)', () => {
  it('puts the chords with the fewest black keys first', () => {
    const pool = poolOf('major-triads')
    expect(pool.showable.map((item) => pool.label(item.key))).toEqual([
      'C',
      'F',
      'G',
      'D',
      'E',
      'A',
      'B♭',
      'C♯',
      'E♭',
      'A♭',
      'B',
      'F♯',
    ])
  })

  it('leaves out what is passed or set aside', () => {
    const pool = poolOf('major-triads', {
      unlockedCount: 6,
      masteredIndices: [0, 2],
      setAsideIndices: [5],
    })
    const keys = pool.showable.map((item) => item.key)
    expect(keys).toHaveLength(9)
    for (const gone of ['0:maj', '2:maj', '5:maj']) {
      expect(keys).not.toContain(gone)
    }
  })

  it('is empty when no more is left than is being learned at once', () => {
    const left = (count: number) =>
      poolOf('major-triads', {
        unlockedCount: 12,
        masteredIndices: Array.from({ length: 12 - count }, (_, i) => i),
        setAsideIndices: [],
      }).showable.length
    expect(left(4)).toBe(4)
    expect(left(3)).toBe(0)
  })

  it('asks an item every way the preset has of it', () => {
    const inversions = poolOf('inversion-drills').showable
    expect(inversions.every((item) => item.combos.length === 2)).toBe(true)
    const hands = poolOf('major-scales', null, ['rh', 'lh']).showable
    expect(
      hands[0]?.combos.map((c) => (isScaleCombo(c) ? c.hand : null)),
    ).toEqual(['rh', 'lh'])
  })

  it('skips keys the pool does not have', () => {
    expect(knownItems(['0:maj'], [], new Set(['0:maj']))).toEqual([])
  })
})

describe('knownWithinMs', () => {
  it('gives a scale its multiplier', () => {
    expect(knownWithinMs('0:maj:any')).toBe(KNOWN_WITHIN_MS)
    expect(knownWithinMs('s:0:major:up-1')).toBe(2 * KNOWN_WITHIN_MS)
  })
})

describe('KnownFinder (§5.5)', () => {
  it('asks a player who knows them all each chord once', () => {
    for (const { id } of PRESETS) {
      const pool = poolOf(id)
      const { asked, known } = play(pool, all)
      const items = pool.showable
      expect(known, id).toHaveLength(items.length)
      expect(asked, id).toHaveLength(
        items.reduce((sum, item) => sum + item.combos.length, 0),
      )
    }
  })

  it('is soon over for a player who knows none', () => {
    for (const { id } of PRESETS) {
      const { asked, known } = play(poolOf(id), none)
      expect(known, id).toEqual([])
      expect(asked.length, id).toBeLessThanOrEqual(COLD_MISSES)
    }
  })

  it('finds the white-key majors a chromatic order scatters', () => {
    const { known, asked } = play(poolOf('major-triads'), (key) =>
      WHITE_ROOTS.includes(key.split(':')[0] ?? ''),
    )
    expect(known).toEqual([
      '0:maj',
      '5:maj',
      '7:maj',
      '2:maj',
      '4:maj',
      '9:maj',
    ])
    // Two misses let the type go, and one of them comes back.
    expect(asked).toHaveLength(9)
  })

  it('has the types take turns', () => {
    const { asked } = play(poolOf('seventh-chords'), all)
    for (let at = 0; at < asked.length; at += 3) {
      const types = asked.slice(at, at + 3).map((key) => key.split(':')[1])
      expect(new Set(types).size).toBe(3)
    }
  })

  it('lets go of types the player does not know after two each', () => {
    const { asked, known } = play(poolOf('triad-qualities'), (key) =>
      /:(maj|min)$/.test(key),
    )
    expect(known).toHaveLength(24)
    for (const type of ['dim', 'aug', 'sus2', 'sus4']) {
      expect(asked.filter((key) => key.endsWith(`:${type}`))).toHaveLength(2)
    }
  })

  it('asks a slip again once, a few chords later', () => {
    const { asked, known } = play(poolOf('major-triads'), all, [1])
    expect(known).toHaveLength(12)
    expect(asked[1]).toBe('5:maj')
    expect(asked.indexOf('5:maj', 2)).toBe(2 + AGAIN_AFTER)
    expect(asked).toHaveLength(13)
  })

  it('survives two slips in a row, wherever they come', () => {
    for (let at = 0; at < 11; at++) {
      const { known } = play(poolOf('major-triads'), all, [at, at + 1])
      expect(known, `slips at ${at}`).toHaveLength(12)
    }
  })

  it('counts an item only when every way of it was right', () => {
    const { known } = play(
      poolOf('inversion-drills'),
      (_, combo) => !comboKey(combo).endsWith(':second-inversion'),
    )
    expect(known).toEqual([])
  })

  it('never asks a chord more than twice', () => {
    let seed = 1
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (const { id } of PRESETS) {
      const { asked } = play(poolOf(id), () => random() < 0.5)
      const counts = new Map<string, number>()
      for (const key of asked) counts.set(key, (counts.get(key) ?? 0) + 1)
      const ways = poolOf(id).showable[0]?.combos.length ?? 1
      expect(Math.max(...counts.values()), id).toBeLessThanOrEqual(ways + 1)
    }
  })
})
