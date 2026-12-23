import { describe, expect, it } from 'vitest'
import {
  BUILT_IN_VOICING_LIBRARY,
  voicingLibrary,
  type VoicingRule,
} from '../theory'
import {
  comboKey,
  comboKeySide,
  comboKeyBucket,
  parseComboKey,
  type Combo,
  type ScaleCombo,
  voicingHand,
} from './combos'
import { gradeScaleOf } from './stats'

describe('parseComboKey', () => {
  it('round-trips comboKey', () => {
    const combo: Combo = { root: 3, typeId: 'min7', voicingId: 'any' }
    expect(parseComboKey(comboKey(combo))).toEqual(combo)
    const inversion: Combo = {
      root: 11,
      typeId: 'maj',
      voicingId: 'second-inversion',
    }
    expect(parseComboKey(comboKey(inversion))).toEqual(inversion)
  })

  it('rejects malformed or unknown keys', () => {
    expect(parseComboKey('')).toBeNull()
    expect(parseComboKey('garbage')).toBeNull()
    expect(parseComboKey('0:maj')).toBeNull() // no voicing
    expect(parseComboKey('12:maj:any')).toBeNull() // root out of range
    expect(parseComboKey('x:maj:any')).toBeNull()
    expect(parseComboKey('0:notatype:any')).toBeNull()
    expect(parseComboKey('0:maj:notavoicing')).toBeNull()
  })

  it('resolves custom voicing rules through the library (Phase 9)', () => {
    const lib = voicingLibrary([
      {
        id: 'rule-x1',
        name: 'Custom',
        bass: { kind: 'any' },
        doubling: 'exact',
      },
    ])
    const combo: Combo = { root: 5, typeId: 'maj7', voicingId: 'rule-x1' }
    expect(parseComboKey(comboKey(combo), lib)).toEqual(combo)
    // The same key is stale once the rule is gone (default library).
    expect(parseComboKey(comboKey(combo))).toBeNull()
  })
})

describe('scale combo keys (§8)', () => {
  it('keeps chord keys byte-identical to before scales', () => {
    expect(comboKey({ root: 3, typeId: 'min7', voicingId: 'any' })).toBe(
      '3:min7:any',
    )
  })

  it('prefixes scale keys and round-trips them', () => {
    const combo: ScaleCombo = {
      kind: 'scale',
      root: 3,
      scaleTypeId: 'harmonic-minor',
      shapeId: 'updown-2',
      hand: 'rh',
    }
    expect(comboKey(combo)).toBe('s:3:harmonic-minor:updown-2')
    expect(parseComboKey(comboKey(combo))).toEqual(combo)
  })

  it('keeps a right-hand run on the pre-hands key; suffixes the left (§8)', () => {
    const run: ScaleCombo = {
      kind: 'scale',
      root: 0,
      scaleTypeId: 'major',
      shapeId: 'up-1',
      hand: 'lh',
    }
    expect(comboKey(run)).toBe('s:0:major:up-1:lh')
    expect(parseComboKey('s:0:major:up-1:lh')).toEqual(run)
    // History written before hands reads as the right hand's.
    expect(parseComboKey('s:0:major:up-1')).toEqual({ ...run, hand: 'rh' })
    // A block has no hand, and can't be given one.
    expect(parseComboKey('s:0:major:block')).toEqual({
      ...run,
      shapeId: 'block',
      hand: null,
    })
    expect(parseComboKey('s:0:major:block:lh')).toBeNull()
    expect(parseComboKey('s:0:major:up-1:rh')).toBeNull()
  })

  it('parses stale or malformed scale keys to null', () => {
    expect(parseComboKey('s:0:whole-tone:up-1')).toBeNull() // removed type
    expect(parseComboKey('s:0:major:up-4')).toBeNull() // removed shape
    expect(parseComboKey('s:12:major:up-1')).toBeNull()
    expect(parseComboKey('s:0:major')).toBeNull()
    expect(parseComboKey('s:0:major:up-1:x')).toBeNull()
  })
})

describe('comboKeySide (§8)', () => {
  it('reads the side off the key', () => {
    expect(comboKeySide('0:maj:any')).toBe('chords')
    expect(comboKeySide('s:0:major:up-1')).toBe('scales')
    expect(comboKeySide('s:0:blues:up-9')).toBe('scales') // stale still counts
  })

  it('counts chords by ear apart from the chords side they are played on', () => {
    expect(comboKeySide('e:0:maj:any')).toBe('chords')
    expect(comboKeyBucket('e:0:maj:any')).toBe('ear')
    expect(comboKeySide('n:0:maj:any')).toBe('chords')
    expect(comboKeyBucket('n:0:maj:any')).toBe('smooth')
    expect(comboKeyBucket('0:maj:any')).toBe('chords')
    expect(comboKeyBucket('s:0:major:up-1')).toBe('scales')
  })
})

describe('chord hand keys (§3.3)', () => {
  const plain: Combo = { root: 0, typeId: 'min7', voicingId: 'any' }

  it('keep a chord with no hand on the key it always had', () => {
    expect(comboKey(plain)).toBe('0:min7:any')
    expect(parseComboKey('0:min7:any')).toEqual(plain)
  })

  it('round-trip each hand on a key of its own, on the chords side', () => {
    for (const hand of ['rh', 'lh'] as const) {
      const key = `${hand}:0:min7:any`
      expect(comboKey({ ...plain, hand })).toBe(key)
      expect(parseComboKey(key)).toEqual({ ...plain, hand })
      expect(comboKeyBucket(key)).toBe('chords')
      expect(gradeScaleOf(key)).toBe(1)
    }
  })

  it('go to nothing on anything but a chord by name', () => {
    for (const key of [
      'lh:e:0:min7:any',
      'lh:rh:0:min7:any',
      'lh:s:0:major:up-1',
      'lh:s:0:major:up-1:lh',
      'lh:0:gone:any',
      'lh:',
    ]) {
      expect(parseComboKey(key), key).toBeNull()
    }
  })
})

describe('voicingHand (§3.3)', () => {
  const rule = (id: string) => BUILT_IN_VOICING_LIBRARY.get(id)!

  it('gives the hand where one hand can hold the chord', () => {
    expect(voicingHand('maj', rule('any'), 'lh')).toBe('lh')
    expect(voicingHand('maj', rule('first-inversion'), 'rh')).toBe('rh')
    expect(voicingHand('dom9', rule('root-position'), 'lh')).toBe('lh')
    // A chord with its octave on top.
    const octave = { ...rule('any'), span: { min: 12 } } as VoicingRule
    expect(voicingHand('maj', octave, 'lh')).toBe('lh')
  })

  it('gives none where it takes two', () => {
    const pattern: VoicingRule = {
      kind: 'pattern',
      id: 'p',
      name: 'P',
      leftHand: [1, 5],
      rightHand: [1, 3, 5],
    }
    expect(voicingHand('maj', pattern, 'lh')).toBeNull()
    expect(voicingHand('maj', rule('open'), 'lh')).toBeNull()
    expect(voicingHand('dom11', rule('any'), 'lh')).toBeNull()
  })
})

describe('ear keys (§6.7)', () => {
  it('round-trip, apart from the same chord by name', () => {
    const byName: Combo = { root: 0, typeId: 'min7', voicingId: 'any' }
    const heard: Combo = { ...byName, ear: true }
    expect(comboKey(heard)).toBe('e:0:min7:any')
    expect(parseComboKey('e:0:min7:any')).toEqual(heard)
    expect(parseComboKey('0:min7:any')).toEqual(byName)
    // A smooth change is a third (§6.10).
    const smooth: Combo = { ...byName, smooth: true }
    expect(comboKey(smooth)).toBe('n:0:min7:any')
    expect(parseComboKey('n:0:min7:any')).toEqual(smooth)
    expect(comboKey({ ...smooth, hand: 'lh' })).toBe('n:0:min7:any')
    expect(parseComboKey('lh:n:0:min7:any')).toBeNull()
  })

  it('keep a custom voicing id with colons whole', () => {
    const rule: VoicingRule = {
      id: 'mine:v:2',
      name: 'Mine',
      bass: { kind: 'any' },
      doubling: 'allowed',
    }
    const combo: Combo = {
      root: 3,
      typeId: 'maj',
      voicingId: rule.id,
      ear: true,
    }
    expect(parseComboKey(comboKey(combo), voicingLibrary([rule]))).toEqual(
      combo,
    )
  })

  it('parse to nothing when stale', () => {
    for (const key of [
      'e:',
      'e:0:min7',
      'e:12:maj:any',
      'e:0:nope:any',
      'e:0:maj:gone',
      'e:s:0:major:up-1',
      'e:e:0:maj:any',
    ]) {
      expect(parseComboKey(key), key).toBeNull()
    }
  })
})
