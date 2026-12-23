import { describe, expect, it } from 'vitest'
import {
  ALL_PITCH_CLASSES,
  BUILT_IN_VOICING_LIBRARY,
  CHORD_TYPES,
  formatSpelling,
  pitchClass,
  realizeVoicing,
  type ChordTypeId,
} from '../theory'
import type { ChordCombo } from './combos'
import {
  byEar,
  EAR_BASS_MS,
  earHint,
  earMatches,
  earNotes,
  earOffer,
} from './ear'
import { builtInPresets, expandPreset } from './presets'
import { poolChordKey } from './progress'
import { createPrompt } from './prompts'
import { DEFAULT_PRACTICE_SETTINGS } from './settings'

const SETTINGS = DEFAULT_PRACTICE_SETTINGS

const combosOf = (presetId: string) =>
  expandPreset(builtInPresets().find((p) => p.id === presetId)!).combos
const offer = (combos: readonly ChordCombo[], ...passed: string[]) =>
  earOffer(combos, new Set(passed), BUILT_IN_VOICING_LIBRARY)
const presetOffer = (presetId: string, passed?: readonly string[]) => {
  const combos = combosOf(presetId)
  return earOffer(
    combos,
    new Set(passed ?? combos.map(poolChordKey)),
    BUILT_IN_VOICING_LIBRARY,
  )
}
const chord = (
  root: number,
  typeId: ChordTypeId,
  voicingId = 'any',
): ChordCombo => ({ root, typeId, voicingId })
const heard = (root: number, typeId: ChordTypeId, voicingId = 'any') =>
  byEar(createPrompt(chord(root, typeId, voicingId)))
const held = (...notes: number[]) => new Set(notes)

describe('earOffer (§6.7)', () => {
  it('deals the passed chords that share a bass note', () => {
    const result = presetOffer('seventh-chords', [
      '0:maj7',
      '0:min7',
      '0:dom7',
      '1:maj7', // alone on C♯
      '2:maj7',
      '2:dom7',
    ])
    expect(result.blocked).toBeNull()
    expect(result.chords).toBe(5)
    expect(result.basses).toEqual([0, 2])
    expect(result.combos.every((combo) => combo.ear)).toBe(true)
    expect(result.combos.map((combo) => combo.root)).toEqual([0, 0, 0, 2, 2])
  })

  it('says when a preset never has two on one bass note', () => {
    for (const id of ['major-triads', 'minor-triads', 'diatonic']) {
      expect(presetOffer(id), id).toMatchObject({
        blocked: 'one-per-bass',
        combos: [],
      })
    }
  })

  it('says when more has to be passed first', () => {
    expect(presetOffer('seventh-chords', []).blocked).toBe('not-passed')
    expect(presetOffer('seventh-chords', ['0:maj7', '1:min7']).blocked).toBe(
      'not-passed',
    )
  })

  it('goes by the note at the bottom, not the root', () => {
    // C maj and A maj both sit on E: 1st and 2nd inversion.
    const drills = presetOffer('inversion-drills', ['0:maj', '9:maj'])
    expect(drills.blocked).toBeNull()
    expect(drills.basses).toEqual([4])
    expect(drills.combos).toEqual([
      { ...chord(0, 'maj', 'first-inversion'), ear: true },
      { ...chord(9, 'maj', 'second-inversion'), ear: true },
    ])
  })

  it('does not count one chord voiced two ways, or two names for one sound', () => {
    expect(
      offer([chord(0, 'maj', 'closed'), chord(0, 'maj', 'open')], '0:maj')
        .blocked,
    ).toBe('one-per-bass')
    // C E G A either way.
    expect(
      offer(
        [chord(0, 'maj6'), chord(9, 'min7', 'first-inversion')],
        '0:maj6',
        '9:min7',
      ).blocked,
    ).toBe('one-per-bass')
  })

  it('leaves scales out', () => {
    expect(
      earOffer(
        [
          {
            kind: 'scale',
            root: 0,
            scaleTypeId: 'major',
            shapeId: 'up-1',
            hand: 'rh',
          },
        ],
        new Set(['s:0:major']),
        BUILT_IN_VOICING_LIBRARY,
      ).combos,
    ).toEqual([])
  })
})

describe('byEar (§6.7)', () => {
  it('puts every chord on one bass note in the same octave', () => {
    const lowest = new Map<number, number>()
    for (const type of CHORD_TYPES) {
      for (const rule of BUILT_IN_VOICING_LIBRARY.rules) {
        for (const root of ALL_PITCH_CLASSES) {
          if (realizeVoicing({ root, type }, rule) === null) continue
          const { example, ear } = heard(root, type.id, rule.id)
          const low = Math.min(...example)
          expect(pitchClass(low)).toBe(ear.bass.pc)
          expect(lowest.get(ear.bass.pc) ?? low).toBe(low)
          lowest.set(ear.bass.pc, low)
        }
      }
    }
    expect(lowest.size).toBe(12)
  })

  it('keeps the voicing it moves', () => {
    const plain = createPrompt(chord(1, 'min7'))
    const moved = byEar(plain).example
    const shift = moved[0]! - plain.example[0]!
    expect(Math.abs(shift % 12)).toBe(0)
    expect(moved).toEqual(plain.example.map((note) => note + shift))
  })

  it('spells the bass one way whatever stands on it', () => {
    const names = (['maj', 'min', 'dom7'] as const).map((typeId) =>
      formatSpelling(heard(1, typeId).ear.bass),
    )
    expect(new Set(names)).toEqual(new Set(['C♯']))
  })

  it('names the voicing only when it asks for more than the bass', () => {
    const shown = (voicingId: string) =>
      heard(0, 'maj', voicingId).ear.voicingShown
    expect(shown('any')).toBe(false)
    expect(shown('first-inversion')).toBe(false) // E + "1st inversion" = C
    expect(shown('closed')).toBe(true)
    expect(shown('open')).toBe(true)
  })
})

describe('earNotes (§6.7)', () => {
  it('plays the bass alone, then the whole chord with it', () => {
    const notes = earNotes({ notes: [48, 52, 55], bassFirst: true })
    expect(notes.map(({ midi, atMs }) => [midi, atMs])).toEqual([
      [48, 0],
      [48, EAR_BASS_MS],
      [52, EAR_BASS_MS],
      [55, EAR_BASS_MS],
    ])
  })

  it('or the chord alone', () => {
    const notes = earNotes({ notes: [48, 52, 55], bassFirst: false })
    expect(notes.map(({ midi, atMs }) => [midi, atMs])).toEqual([
      [48, 0],
      [52, 0],
      [55, 0],
    ])
  })
})

describe('earMatches (§6.7)', () => {
  const right = (notes: Set<number>, prompt = heard(0, 'maj7')) =>
    earMatches(notes, prompt, SETTINGS)

  it('takes any octave, order and spread above the bass', () => {
    expect(right(held(48, 52, 55, 59))).toBe(true)
    expect(right(held(36, 59, 64, 67))).toBe(true)
  })

  it('refuses the right notes over another bass', () => {
    expect(right(held(52, 55, 59, 60))).toBe(false)
  })

  it('tells C6 from Am7 by the bass', () => {
    const c6 = held(48, 52, 55, 57)
    const am7 = held(45, 48, 52, 55)
    expect(right(c6, heard(0, 'maj6'))).toBe(true)
    expect(right(am7, heard(0, 'maj6'))).toBe(false)
    expect(right(am7, heard(9, 'min7'))).toBe(true)
    expect(right(c6, heard(9, 'min7'))).toBe(false)
  })

  it('never lets an extra note through, whatever the setting', () => {
    const loose = { ...SETTINGS, strictExtraNotes: false }
    expect(earMatches(held(48, 52, 55, 58), heard(0, 'maj'), loose)).toBe(false)
  })
})

describe('earHint (§6.7)', () => {
  const hint = (
    misses: number,
    notes: Set<number>,
    prompt = heard(0, 'maj7'),
  ) => earHint(misses, notes, prompt, SETTINGS)

  it('names the chord that was played, and the bass when it is off', () => {
    expect(hint(1, held(48, 52, 55, 58))).toEqual({
      kind: 'played',
      name: 'C dom7',
    })
    expect(hint(1, held(52, 55, 60, 64))).toEqual({
      kind: 'played',
      name: 'C maj over E',
    })
  })

  it('has no name for what is no chord', () => {
    expect(hint(1, held(48, 49, 50, 51))).toEqual({
      kind: 'played',
      name: null,
    })
  })

  it('says which part of the rule failed when the chord is right', () => {
    expect(hint(1, held(48, 55, 64), heard(0, 'maj', 'closed'))).toEqual({
      kind: 'constraint',
      text: 'Span too wide',
    })
  })

  it('shows the answer from the second miss', () => {
    expect(hint(2, held(48, 52, 55, 58))).toEqual({
      kind: 'reveal',
      notes: heard(0, 'maj7').example,
      played: 'C dom7',
    })
  })
})
