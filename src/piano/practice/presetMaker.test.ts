import { describe, expect, it } from 'vitest'
import { BUILT_IN_VOICING_LIBRARY } from '../theory'
import { createPoolResolver } from './pool'
import {
  chordListText,
  moveListed,
  passedTakenOut,
  progressForCopy,
  readChordList,
  removeListed,
} from './presetMaker'
import { builtInPresets, poolChords, type Preset } from './presets'
import type { PresetProgressRecord } from './progress'
import { InMemoryComboStats } from './stats'

describe('a list of chords (§7.7)', () => {
  it('reads what is typed, each chord once and in its order', () => {
    const list = readChordList('Am F, C | G\nF Bbmaj7')
    expect(list.chords).toEqual([
      { root: 9, typeId: 'min' },
      { root: 5, typeId: 'maj' },
      { root: 0, typeId: 'maj' },
      { root: 7, typeId: 'maj' },
      { root: 10, typeId: 'maj7' },
    ])
    expect(list.problems).toEqual([])
  })

  it('takes two names of one chord, and an inversion of it, as the same', () => {
    const list = readChordList('D#m Ebm C C/E')
    expect(list.items.map(({ text }) => text)).toEqual(['D#m', 'C'])
    expect(list.slash).toBe(true)
  })

  it('keeps a word it can’t read, and says so', () => {
    const list = readChordList('Am H7 C')
    expect(list.items.map(({ chord }) => chord === null)).toEqual([
      false,
      true,
      false,
    ])
    expect(list.chords).toHaveLength(2)
    expect(list.problems).toHaveLength(1)
  })

  it('reads back every chord it writes, for the largest built-in too', () => {
    for (const preset of builtInPresets()) {
      const chords = poolChords(preset.pool)
      const list = readChordList(chordListText(chords))
      expect(list.chords).toEqual(chords)
      expect(list.problems).toEqual([])
    }
  })

  it('moves and takes out one', () => {
    const list = readChordList('Am F C G')
    expect(moveListed(list, 1, -1)).toBe('F Am C G')
    expect(moveListed(list, 1, 1)).toBe('Am C F G')
    expect(removeListed(list, 1)).toBe('Am C G')
  })
})

const TRIADS: Preset = {
  id: 'triads',
  name: 'Triads',
  pool: { kind: 'product', roots: [0, 2, 4, 5, 7, 9], chordTypes: ['maj'] },
  voicingIds: ['any'],
}

const poolsWith = (
  record: PresetProgressRecord | null,
  copy: Partial<Preset>,
) => {
  const other = { ...TRIADS, ...copy, id: 'copy' } as Preset
  const resolve = createPoolResolver({
    presets: () => [TRIADS, other],
    voicings: () => BUILT_IN_VOICING_LIBRARY,
    storedProgress: (id) => (id === 'triads' ? record : null),
    unlockByFifths: () => false,
    learningAtOnce: () => 3,
    stats: new InMemoryComboStats(),
  })
  return { source: resolve('triads', 0), copy: resolve('copy', 0) }
}

const PASSED: PresetProgressRecord = {
  unlockedCount: 5, // C D E F G
  masteredIndices: [0, 1, 3],
  setAsideIndices: [2],
}

describe('the progress of a copy (§5.1)', () => {
  it('has what the first one passed, by chord', () => {
    const { source, copy } = poolsWith(PASSED, {
      pool: {
        kind: 'explicit',
        chords: [
          { root: 5, typeId: 'maj' },
          { root: 0, typeId: 'maj' },
          { root: 2, typeId: 'min' },
          { root: 4, typeId: 'maj' },
        ],
      },
    })
    const record = progressForCopy(source, copy)
    expect(record).toMatchObject({ masteredIndices: [0, 1] })
    expect(copy.withProgress(record!).passList()).toMatchObject([
      { label: 'F', passed: true },
      { label: 'C', passed: true },
      { label: 'Dm', passed: false, unlocked: true },
      { label: 'E', passed: false, unlocked: true },
    ])
  })

  it('starts fresh where it asks a voicing the first one didn’t', () => {
    const { source, copy } = poolsWith(PASSED, {
      voicingIds: ['any', 'first-inversion'],
    })
    expect(progressForCopy(source, copy)).toBeNull()
  })

  it('starts fresh from one with nothing passed', () => {
    const { source, copy } = poolsWith(null, {})
    expect(progressForCopy(source, copy)).toBeNull()
  })
})

describe('what an edit takes out', () => {
  it('names the passed chords that go', () => {
    const { source } = poolsWith(PASSED, {})
    expect(passedTakenOut(source, ['0:maj', '4:maj'])).toEqual(['D', 'F'])
    expect(passedTakenOut(source, source.chordOrder)).toEqual([])
  })
})
