import { beforeEach, describe, expect, it } from 'vitest'
import { defaultState } from '../storage/schema'
import { voicingLibrary, type PitchClass, type VoicingRule } from '../theory'
import { appStorage } from '../storage'
import { libraryStore } from './libraryStore'
import { knownOffer } from './knownStore'
import { practiceStore } from './practiceStore'
import {
  moveProgress,
  passedTakenOutBy,
  resetProgress,
  undoProgress,
} from './presetProgress'

const saved = (id: string) => appStorage.state.presetProgress[id]

const PASSED = {
  unlockedCount: 6,
  masteredIndices: [0, 1, 2],
  setAsideIndices: [],
}

// The Presets page works on any preset, picked or not (§7.7).
describe.each([
  ['the picked preset', 'major-triads'],
  ['another preset', 'minor-triads'],
])('changing the progress of %s', (_, id) => {
  beforeEach(() => {
    appStorage.replace(defaultState())
    practiceStore.getState().setPreset('seventh-chords')
    practiceStore.getState().setPreset('major-triads')
    practiceStore.getState().resetPresetProgress(id)
  })

  const chord = id === 'major-triads' ? '3:maj' : '3:min'

  it('sets a chord aside and takes it back', () => {
    practiceStore.getState().saveProgress(PASSED, id)
    const moved = moveProgress(id, 0, (pool) => pool.setAside(chord))
    expect(saved(id)?.setAsideIndices).toEqual([3])
    // One waiting chord went, so the next opened in its place.
    expect(moved?.opened).toHaveLength(1)
    expect(undoProgress(moved!.change)).toBe(true)
    expect(saved(id)).toEqual(PASSED)
  })

  it('leaves no progress behind on one that had none', () => {
    const moved = moveProgress(id, 0, (pool) => pool.open(chord))
    expect(saved(id)?.unlockedCount).toBe(4)
    expect(knownOffer(id, 0)).toBe('later')
    undoProgress(moved!.change)
    expect(saved(id)).toBeUndefined()
    expect(knownOffer(id, 0)).toBe('first')
  })

  it('says when nothing moved', () => {
    expect(moveProgress(id, 0, (pool) => pool.setAside(chord))).toBeNull()
  })

  it('takes back a reset', () => {
    practiceStore.getState().saveProgress(PASSED, id)
    const change = resetProgress(id)
    expect(saved(id)).toBeUndefined()
    undoProgress(change)
    expect(saved(id)).toEqual(PASSED)
    if (id === 'major-triads') {
      expect(practiceStore.getState().progress.passed).toBe(3)
    }
  })

  it('doesn’t take back what was practiced on since', () => {
    practiceStore.getState().saveProgress(PASSED, id)
    const change = resetProgress(id)
    const later = { ...PASSED, unlockedCount: 7 }
    practiceStore.getState().saveProgress(later, id)
    expect(undoProgress(change)).toBe(false)
    expect(saved(id)).toEqual(later)
  })
})

describe('deleting a preset of the player’s own', () => {
  it('and putting it back finds its place and its progress', () => {
    appStorage.replace(defaultState())
    libraryStore.getState().reload()
    const own = (id: string) => ({
      id,
      name: id,
      pool: {
        kind: 'product' as const,
        roots: [0, 2, 4, 5, 7, 9],
        chordTypes: ['maj' as const],
      },
      voicingIds: ['any'],
    })
    const { savePreset, deletePreset } = libraryStore.getState()
    for (const id of ['preset-a', 'preset-b', 'preset-c']) savePreset(own(id))
    practiceStore.getState().saveProgress(PASSED, 'preset-b')
    practiceStore.getState().setPreset('preset-b')

    deletePreset('preset-b')
    expect(practiceStore.getState().presetId).not.toBe('preset-b')

    savePreset(own('preset-b'), 1)
    practiceStore.getState().setPreset('preset-b')
    expect(libraryStore.getState().customPresets.map(({ id }) => id)).toEqual([
      'preset-a',
      'preset-b',
      'preset-c',
    ])
    expect(practiceStore.getState().progress.passed).toBe(3)
  })
})

describe('a preset whose voicing or list is edited', () => {
  const rule = (rightHand: number[]) => ({
    kind: 'pattern' as const,
    id: 'rule-a',
    name: 'mine',
    leftHand: [1],
    rightHand,
  })
  const own = (roots: number[]) => ({
    id: 'preset-a',
    name: 'mine',
    pool: {
      kind: 'explicit' as const,
      chords: roots.map((root) => ({
        root: root as PitchClass,
        typeId: 'maj' as const,
      })),
    },
    voicingIds: ['rule-a'],
  })

  beforeEach(() => {
    appStorage.replace(defaultState())
    libraryStore.getState().reload()
    libraryStore.getState().saveRule(rule([3, 5]))
    libraryStore.getState().savePreset(own([9, 5, 0, 7]))
    practiceStore.getState().saveProgress(PASSED, 'preset-a')
  })

  it('names the passed chords either edit takes out', () => {
    const library = (r: VoicingRule) => voicingLibrary([r])
    expect(passedTakenOutBy(own([9, 0, 7]), library(rule([3, 5])))).toEqual([
      'F',
    ])
    expect(
      passedTakenOutBy(own([9, 5, 0, 7]), library(rule([3, 5, 1]))),
    ).toEqual([])
    // A triad has no 7th, so none of them can be played any more.
    expect(
      passedTakenOutBy(own([9, 5, 0, 7]), library(rule([3, 5, 7]))),
    ).toEqual(['A', 'F', 'C'])
  })

  it('has none to name once nothing in it can be played', () => {
    practiceStore.getState().saveProgress(PASSED, 'major-triads')
    libraryStore.getState().saveRule(rule([3, 5, 7]))
    expect(
      passedTakenOutBy(
        own([2]),
        voicingLibrary(libraryStore.getState().customRules),
      ),
    ).toEqual([])
  })

  it('doesn’t take a reset back once its chords have moved', () => {
    const change = resetProgress('preset-a')
    // As another window would: nothing is saved for it, so nothing is carried.
    libraryStore.getState().savePreset(own([7, 9, 5, 0]))
    expect(undoProgress(change)).toBe(false)
    expect(saved('preset-a')).toBeUndefined()
  })
})
