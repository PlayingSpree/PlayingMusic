import { chordPitchClasses, getChordType, type ChordTypeId } from './chordTypes'
import { ALL_PITCH_CLASSES, pitchClass, type PitchClass } from './notes'
import type { Progression } from './progressions'
import { getScaleType } from './scaleTypes'
import { MAJOR_SCALE_SEMITONES } from './spelling'

// Which key chords are in: a guess for the player to correct (PIANO.md §6.5).

export interface Key {
  key: PitchClass
  mode: Progression['mode']
}

interface PlainChord {
  root: PitchClass
  typeId: ChordTypeId
}

const SCALES: Record<Key['mode'], readonly number[]> = {
  major: MAJOR_SCALE_SEMITONES,
  minor: getScaleType('natural-minor').intervals.map((i) => i.semitones),
}

// A tone above the triad says less about the key: a blues has a seventh on
// every chord, and most of them are outside it.
const TRIAD_TONES = 3
const HIGH_TONE_WEIGHT = 0.25

// Worth two borrowed chords: C E♭ F A♭ B♭ C is in C, whatever is between.
const COMES_HOME_WEIGHT = 2

const MINOR_THIRD = 3
const MAJOR_THIRD = 4

const thirdOf = (typeId: ChordTypeId) =>
  getChordType(typeId).intervals[1]?.semitones

function outside({ root, typeId }: PlainChord, { key, mode }: Key): number {
  const degree = pitchClass(root - key)
  const chord = { root: degree, type: getChordType(typeId) }
  // Minor borrows the raised seventh for V and vii°.
  const borrows =
    mode === 'minor' &&
    (degree === 7 || (degree === 11 && thirdOf(typeId) === MINOR_THIRD))
  return chordPitchClasses(chord).reduce((sum, tone, i) => {
    const raised = borrows && tone === 11
    if (raised || SCALES[mode].includes(tone)) return sum
    return sum + (i < TRIAD_TONES ? 1 : HIGH_TONE_WEIGHT)
  }, 0)
}

function isHome(chord: PlainChord | undefined, { key, mode }: Key): boolean {
  if (chord === undefined || chord.root !== key) return false
  const other = mode === 'major' ? MINOR_THIRD : MAJOR_THIRD
  return thirdOf(chord.typeId) !== other
}

// The tones each key leaves out, against how much the chords sound at home in
// it: starting on its own chord counts most, ending on it and having it at all
// less. Am F C G is A minor by that, and C G Am F is C major. Doing both, it
// comes home, which outweighs the rest.
export function findKey(chords: readonly PlainChord[]): Key {
  const counts = new Map<string, { chord: PlainChord; count: number }>()
  for (const chord of chords) {
    const name = `${chord.root}:${chord.typeId}`
    counts.set(name, { chord, count: (counts.get(name)?.count ?? 0) + 1 })
  }
  const distinct = [...counts.values()]
  let best: { found: Key; score: number; out: number } | null = null
  // Major first, and a later key has to beat it: a tie is a major key.
  for (const mode of ['major', 'minor'] as const) {
    for (const key of ALL_PITCH_CLASSES) {
      const found = { key, mode }
      const out = distinct.reduce(
        (sum, { chord, count }) => sum + outside(chord, found) * count,
        0,
      )
      const starts = isHome(chords[0], found)
      const ends = isHome(chords.at(-1), found)
      const home =
        (starts ? 1 : 0) +
        (ends ? 0.5 : 0) +
        (starts && ends ? COMES_HOME_WEIGHT : 0) +
        (distinct.some(({ chord }) => isHome(chord, found)) ? 0.5 : 0)
      // The average chord's tones times how many different ones there are, so a
      // bridge in another key, heard once, doesn't outweigh the verses. In
      // whole numbers, for the ties: both sides times the length.
      const score = out * distinct.length - home * chords.length
      const better =
        best === null ||
        score < best.score ||
        (score === best.score && mode === best.found.mode && out < best.out)
      if (better) best = { found, score, out }
    }
  }
  return best?.found ?? { key: 0, mode: 'major' }
}
