import { describe, expect, it } from 'vitest'
import { BUILT_IN_VOICING_LIBRARY } from '../theory'
import {
  defaultPresetName,
  describePreset,
  PRESET_GUIDE,
  presetAbout,
} from './presetGuide'
import { builtInPresets, builtInScalePresets, type Preset } from './presets'

const describeIt = (preset: Preset) =>
  describePreset(preset, BUILT_IN_VOICING_LIBRARY)

const chordPreset = (fields: Partial<Preset>): Preset =>
  ({
    id: 'preset-a',
    name: 'Mine',
    pool: { kind: 'explicit', chords: [{ root: 9, typeId: 'min' }] },
    voicingIds: ['any'],
    ...fields,
  }) as Preset

describe('the preset guide (§7.7)', () => {
  it('has every built-in preset once, on its own side', () => {
    const idsOf = (side: 'chords' | 'scales') =>
      PRESET_GUIDE[side].flatMap((group) => group.presets.map(({ id }) => id))
    const sorted = (ids: readonly string[]) => ids.toSorted()
    expect(sorted(idsOf('chords'))).toEqual(
      sorted(builtInPresets().map(({ id }) => id)),
    )
    expect(sorted(idsOf('scales'))).toEqual(
      sorted(builtInScalePresets().map(({ id }) => id)),
    )
  })

  it('describes a preset of the player’s own by what is in it', () => {
    expect(
      describeIt(
        chordPreset({
          pool: {
            kind: 'explicit',
            chords: [
              { root: 9, typeId: 'min' },
              { root: 5, typeId: 'maj' },
              { root: 0, typeId: 'maj' },
              { root: 7, typeId: 'dom7' },
              { root: 4, typeId: 'min' },
            ],
          },
        }),
      ),
    ).toBe('Am F C G7 …')
    expect(
      describeIt(chordPreset({ pool: { kind: 'diatonic', key: 7 } })),
    ).toBe('Triads in G major')
    expect(
      describeIt({
        kind: 'scale',
        id: 'preset-b',
        name: '',
        pool: {
          kind: 'product',
          roots: [5, 10, 3],
          scaleTypes: ['major', 'dorian'],
        },
        shapeIds: ['up-1', 'updown-2'],
      }),
    ).toBe('Major, Dorian · F B♭ E♭ · 1 octave ↑, 2 octaves ↕')
  })

  it('says the voicings only when some are asked for', () => {
    const preset = chordPreset({ voicingIds: ['first-inversion'] })
    expect(describeIt(preset)).toBe('Am · 1st Inversion')
    expect(presetAbout(preset, BUILT_IN_VOICING_LIBRARY)).toBe(
      'Am · 1st Inversion',
    )
  })

  it('keeps the name it gives within what is saved of one', () => {
    const preset = chordPreset({
      pool: {
        kind: 'product',
        roots: [0, 2, 4, 5, 7],
        chordTypes: ['m7b5', 'dim7', 'dom13'],
      },
      voicingIds: ['second-inversion', 'first-inversion'],
    })
    expect(defaultPresetName(preset, BUILT_IN_VOICING_LIBRARY)).toBe(
      'Half-Diminished 7th, Diminished 7th … · C D E F …',
    )
  })
})
