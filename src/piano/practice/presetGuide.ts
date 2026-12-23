import {
  formatSpelling,
  getChordType,
  getScaleShape,
  getScaleType,
  keyDisplayName,
  spellRoot,
  type PitchClass,
  type ScaleTypeId,
  type VoicingLibrary,
} from '../theory'
import type { Side } from './combos'
import { isScalePreset, type Preset } from './presets'
import { songChordLabel } from './song'

// What the Presets page says about each preset (PIANO.md §7.7): the built-in
// ones under headings, easiest first, with a line on what each teaches, and for
// the player's own a line made of what is in it.

export interface GuideGroup {
  title: string
  presets: readonly { id: string; about: string }[]
}

export const PRESET_GUIDE: Record<Side, readonly GuideGroup[]> = {
  chords: [
    {
      title: 'Triads',
      presets: [
        { id: 'major-triads', about: 'C, D, E… on all 12 roots' },
        { id: 'minor-triads', about: 'Cm, Dm, Em… on all 12 roots' },
        {
          id: 'major-minor-triads',
          about: 'Both mixed: what most songs are made of',
        },
        {
          id: 'diatonic',
          about: 'The seven chords of one key',
        },
        {
          id: 'inversion-drills',
          about: 'Major and minor with the 3rd or the 5th at the bottom',
        },
        {
          id: 'triad-qualities',
          about: 'Major, minor, dim, aug, sus2 and sus4',
        },
      ],
    },
    {
      title: 'Sevenths',
      presets: [
        {
          id: 'seventh-chords',
          about: 'maj7, m7 and 7: jazz, soul and blues',
        },
      ],
    },
  ],
  scales: [
    {
      title: 'Major',
      presets: [
        { id: 'major-scales', about: 'One octave up, in all 12 keys' },
        { id: 'major-scales-2-octaves', about: 'Up and back down' },
        { id: 'major-block-scales', about: 'All seven notes held at once' },
      ],
    },
    {
      title: 'Minor',
      presets: [
        {
          id: 'natural-minor-scales',
          about: 'The notes of the relative major, from its 6th',
        },
        { id: 'harmonic-minor-scales', about: 'Natural minor with a raised 7' },
        {
          id: 'melodic-minor-scales',
          about: 'Natural minor with a raised 6 and 7',
        },
        { id: 'minor-scales', about: 'All three, one after another' },
        { id: 'minor-scales-2-octaves', about: 'All three, up and back down' },
      ],
    },
    {
      title: 'Beyond major and minor',
      presets: [
        {
          id: 'pentatonic-blues-scales',
          about: 'Five notes, and the blue note: for playing over songs',
        },
        {
          id: 'modes',
          about: 'Dorian, Phrygian, Lydian, Mixolydian and Locrian',
        },
      ],
    },
    {
      title: 'Arpeggios',
      presets: [
        { id: 'major-arpeggios', about: 'A major chord, note by note' },
        { id: 'minor-arpeggios', about: 'A minor chord, note by note' },
        { id: 'arpeggios-2-octaves', about: 'Both, up and back down' },
        {
          id: 'seventh-arpeggios',
          about: 'maj7, 7, m7, m7♭5 and dim7, note by note',
        },
      ],
    },
  ],
}

const ABOUT = new Map(
  Object.values(PRESET_GUIDE)
    .flat()
    .flatMap((group) => group.presets)
    .map(({ id, about }) => [id, about]),
)

const SHOWN = 4 // the rest of a long list is an ellipsis
const LONG_SHOWN = 2

const listed = (names: readonly string[], separator: string) => {
  const shown = separator === ' ' ? SHOWN : LONG_SHOWN
  return (
    names.slice(0, shown).join(separator) + (names.length > shown ? ' …' : '')
  )
}

const rootNames = (roots: readonly PitchClass[]) =>
  roots.length === 12
    ? '12 roots'
    : listed(
        roots.map((pc) => formatSpelling(spellRoot(pc))),
        ' ',
      )

// A preset in a few words, from what is in it: the line under the name of one of
// the player's own, and as much of it as fits is its name until they give one.
export function describePreset(
  preset: Preset,
  voicings: VoicingLibrary,
): string {
  return partsOf(preset, voicings).join(SEPARATOR)
}

const SEPARATOR = ' · '
const LONGEST_NAME = 60 // what is saved of one (storage/schema.ts)

export function defaultPresetName(
  preset: Preset,
  voicings: VoicingLibrary,
): string {
  let name = ''
  for (const part of partsOf(preset, voicings)) {
    const longer = name === '' ? part : name + SEPARATOR + part
    if (longer.length > LONGEST_NAME) break
    name = longer
  }
  return name
}

// Scale types are named to follow a root, in small letters. On its own one starts
// with a capital, unless that makes another chord of it: m7b5 is no M7b5.
export function scaleTypeTitle(id: ScaleTypeId): string {
  const { name } = getScaleType(id)
  return /^[a-z]+\d/.test(name)
    ? name
    : name.charAt(0).toUpperCase() + name.slice(1)
}

function partsOf(preset: Preset, voicings: VoicingLibrary): string[] {
  if (isScalePreset(preset)) {
    const { roots, scaleTypes } = preset.pool
    const parts = [
      listed(scaleTypes.map(scaleTypeTitle), ', '),
      rootNames(roots),
    ]
    if (preset.shapeIds.some((id) => id !== 'up-1')) {
      parts.push(
        listed(
          preset.shapeIds.map((id) => getScaleShape(id).name),
          ', ',
        ),
      )
    }
    return parts
  }
  const { pool } = preset
  const parts =
    pool.kind === 'explicit'
      ? [
          listed(
            pool.chords.map(({ root, typeId }) =>
              songChordLabel(spellRoot(root), typeId),
            ),
            ' ',
          ),
        ]
      : pool.kind === 'diatonic'
        ? [`Triads in ${keyDisplayName(pool.key)}`]
        : [
            listed(
              pool.chordTypes.map((id) => getChordType(id).name),
              ', ',
            ),
            rootNames(pool.roots),
          ]
  if (preset.voicingIds.some((id) => id !== 'any')) {
    parts.push(
      listed(
        preset.voicingIds.map((id) => voicings.get(id)?.name ?? id),
        ', ',
      ),
    )
  }
  return parts
}

export function presetAbout(preset: Preset, voicings: VoicingLibrary): string {
  return ABOUT.get(preset.id) ?? describePreset(preset, voicings)
}
