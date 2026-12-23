import {
  getChordType,
  type Chord,
  type ChordInterval,
  type ChordTypeId,
} from './chordTypes'
import { pitchClass, type PitchClass } from './notes'
import { getScaleType } from './scaleTypes'
import {
  formatSpelling,
  LETTERS,
  MAJOR_SCALE_SEMITONES,
  scaleKeySignatureTonic,
  spellChordTone,
  spellMajorKeyTonic,
  spellRoot,
  spellScaleTonic,
  type NoteSpelling,
} from './spelling'

// Chord progressions as degrees in a key: one list for every mode that plays
// one. Only common and traditional ones belong here, since the repo is public.
//
// Written as Roman numerals, bars split by |, chords in a bar sharing it
// equally. Numerals always count from the tonic's MAJOR scale, in minor too, so
// A minor's F is ♭VI and never a VI that means something else per mode. Upper
// case is major, lower case minor, ° diminished; 7, maj7, sus4 and the rest as
// on a chart; a degree after a slash is the bass note.

export interface ProgressionChord {
  root: ChordInterval // above the key's tonic
  typeId: ChordTypeId
  bass?: ChordInterval // above the tonic too: the note after a slash
}

export type ProgressionBar = readonly ProgressionChord[]

export interface Progression {
  id: string
  name: string
  mode: 'major' | 'minor'
  // Lengths are in bars, not beats, so a plain progression fits any meter.
  bars: readonly ProgressionBar[]
}

// One the player wrote (PIANO.md §6.5), with the key it was written in.
export interface OwnProgression extends Progression {
  key: PitchClass
}

const NUMERALS = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii']

const UPPER_TYPES: Record<string, ChordTypeId> = {
  '': 'maj',
  '7': 'dom7',
  maj7: 'maj7',
  '6': 'maj6',
  '+': 'aug',
  sus2: 'sus2',
  sus4: 'sus4',
  add9: 'add9',
  maj9: 'maj9',
  '9': 'dom9',
  '11': 'dom11',
  '13': 'dom13',
}

const LOWER_TYPES: Record<string, ChordTypeId> = {
  '': 'min',
  '7': 'min7',
  '6': 'min6',
  '°': 'dim',
  '°7': 'dim7',
  ø7: 'm7b5',
  '9': 'min9',
}

function scaleDegree(mark: string, degree: number): ChordInterval {
  const natural = MAJOR_SCALE_SEMITONES[degree - 1]
  if (natural === undefined) throw new Error(`Not a scale degree: ${degree}`)
  const shift = mark === '♭' ? -1 : mark === '♯' ? 1 : 0
  return { semitones: natural + shift, degree }
}

function parseChord(text: string): ProgressionChord {
  const [, mark = '', numeral = '', suffix = '', bassMark = '', bass] =
    /^([♭♯]?)([IViv]+)(maj[79]|sus[24]|add9|[°ø]7|1[13]|[679°+])?(?:\/([♭♯]?)([1-7]))?$/.exec(
      text,
    ) ?? []
  const degree = NUMERALS.indexOf(numeral.toLowerCase()) + 1
  const types = numeral === numeral.toUpperCase() ? UPPER_TYPES : LOWER_TYPES
  const typeId = types[suffix]
  if (degree === 0 || typeId === undefined) {
    throw new Error(`Not a chord numeral: ${text}`)
  }
  return {
    root: scaleDegree(mark, degree),
    typeId,
    ...(bass === undefined
      ? {}
      : { bass: scaleDegree(bassMark, Number(bass)) }),
  }
}

export function parseBars(text: string): ProgressionBar[] {
  return text.split('|').map((bar) => bar.trim().split(/\s+/).map(parseChord))
}

// The numeral a chord is written as, parseChord's other way round.
export function chordNumeral({ root, typeId, bass }: ProgressionChord): string {
  const degreeText = ({ semitones, degree }: ChordInterval, text: string) => {
    const shift = semitones - (MAJOR_SCALE_SEMITONES[degree - 1] ?? 0)
    return `${shift < 0 ? '♭' : shift > 0 ? '♯' : ''}${text}`
  }
  const lower = NUMERALS[root.degree - 1] ?? ''
  const suffixOf = (types: Record<string, ChordTypeId>) =>
    Object.keys(types).find((suffix) => types[suffix] === typeId)
  const upperSuffix = suffixOf(UPPER_TYPES)
  const name =
    upperSuffix === undefined
      ? `${lower}${suffixOf(LOWER_TYPES) ?? ''}`
      : `${lower.toUpperCase()}${upperSuffix}`
  const slash =
    bass === undefined ? '' : `/${degreeText(bass, String(bass.degree))}`
  return `${degreeText(root, name)}${slash}`
}

const progression = (
  id: string,
  name: string,
  mode: Progression['mode'],
  bars: string,
): Progression => ({ id, name, mode, bars: parseBars(bars) })

export const PROGRESSIONS: readonly Progression[] = [
  progression('one-six-four-five', 'I vi IV V', 'major', 'I | vi | IV | V'),
  progression('one-six-two-five', 'I vi ii V', 'major', 'I | vi | ii | V'),
  progression('one-five-six-four', 'I V vi IV', 'major', 'I | V | vi | IV'),
  progression('six-four-one-five', 'vi IV I V', 'major', 'vi | IV | I | V'),
  progression('one-four-five', 'I IV V', 'major', 'I | IV | V | I'),
  progression('two-five-one', 'ii V I', 'major', 'ii7 | V7 | Imaj7 | Imaj7'),
  progression(
    'circle-of-fifths',
    'Round the circle of fifths',
    'major',
    'I | IV | vii° | iii | vi | ii | V | I',
  ),
  progression(
    'bass-run-down',
    'Bass running down',
    'major',
    'I I/7 | vi I/5 | IV I/3 | V',
  ),
  progression(
    'twelve-bar-blues',
    '12-bar blues',
    'major',
    'I | I | I | I | IV | IV | I | I | V | IV | I | I',
  ),
  // The last bar goes back to V, which leads into the next time round.
  progression(
    'twelve-bar-blues-sevenths',
    '12-bar blues in sevenths',
    'major',
    'I7 | I7 | I7 | I7 | IV7 | IV7 | I7 | I7 | V7 | IV7 | I7 | V7',
  ),
  progression(
    'minor-one-six-four-five',
    'i ♭VI iv V',
    'minor',
    'i | ♭VI | iv | V',
  ),
  progression(
    'minor-one-six-three-seven',
    'i ♭VI ♭III ♭VII',
    'minor',
    'i | ♭VI | ♭III | ♭VII',
  ),
  progression('minor-one-four-five', 'i iv V', 'minor', 'i | iv | V | i'),
  progression('minor-two-five-one', 'ii° V i', 'minor', 'ii° | V7 | i | i'),
  progression('minor-walk-down', 'i ♭VII ♭VI V', 'minor', 'i | ♭VII | ♭VI | V'),
  progression(
    'minor-blues',
    'Minor blues',
    'minor',
    'i | i | i | i | iv | iv | i | i | ♭VI7 | V7 | i | i',
  ),
]

export function getProgression(id: string): Progression {
  const found = PROGRESSIONS.find((p) => p.id === id)
  if (!found) throw new Error(`Unknown progression: ${id}`)
  return found
}

// A chord as a key names it. The bass is the root's own name unless a slash
// asks for another note.
export interface NamedChord {
  chord: Chord
  root: NoteSpelling
  bass: NoteSpelling
}

export function namedChord(
  root: NoteSpelling,
  typeId: ChordTypeId,
  bass: NoteSpelling = root,
): NamedChord {
  return { chord: { root: root.pc, type: getChordType(typeId) }, root, bass }
}

type Mode = Progression['mode']

const minorScale = (key: PitchClass) => ({
  root: key,
  type: getScaleType('natural-minor'),
})

export function keyTonic(key: PitchClass, mode: Mode): NoteSpelling {
  return mode === 'major'
    ? spellMajorKeyTonic(key)
    : spellScaleTonic(minorScale(key))
}

// The notes a tune in this key may use. In minor both sixths and both sevenths,
// as tunes there have them: Greensleeves in A minor has G and G♯, F and F♯.
export function tuneNotes(
  key: PitchClass,
  mode: Mode,
): ReadonlySet<PitchClass> {
  const steps =
    mode === 'major' ? MAJOR_SCALE_SEMITONES : [0, 2, 3, 5, 7, 8, 9, 10, 11]
  return new Set(steps.map((step) => pitchClass(key + step)))
}

// "E♭ major", "C♯ minor".
export function keyName(key: PitchClass, mode: Mode): string {
  return `${formatSpelling(keyTonic(key, mode))} ${mode}`
}

// The major tonic whose signature the key is written under.
export function keySignatureTonic(key: PitchClass, mode: Mode): NoteSpelling {
  return mode === 'major'
    ? keyTonic(key, mode)
    : scaleKeySignatureTonic(minorScale(key))
}

// A sharp or flat on a letter that has one already is a name nobody reads, so
// such a root goes by its plain one.
function spellRootInKey(
  tonic: NoteSpelling,
  root: ChordInterval,
): NoteSpelling {
  const spelling = spellChordTone(tonic, root)
  return Math.abs(spelling.accidental) > 1 ? spellRoot(spelling.pc) : spelling
}

export function progressionInKey(
  { bars, mode }: Pick<Progression, 'bars' | 'mode'>,
  key: PitchClass,
): NamedChord[][] {
  const tonic = keyTonic(key, mode)
  return bars.map((bar) =>
    bar.map(({ root, typeId, bass }) =>
      namedChord(
        spellRootInKey(tonic, root),
        typeId,
        bass && spellRootInKey(tonic, bass),
      ),
    ),
  )
}

// What a degree outside the key is called when the way it was written doesn't
// say: ♭II, ♭III, ♯IV, ♭VI, ♭VII.
const OUTSIDE_DEGREES: Record<number, number> = {
  1: 2,
  3: 3,
  6: 4,
  8: 6,
  10: 7,
}

// The degree a note has in the key's own scale, 0 when it is from outside.
function ownDegree(semitones: number, key: PitchClass, mode: Mode): number {
  const inKey = (scale: readonly number[]) => scale.indexOf(semitones) + 1
  return (
    (mode === 'minor' &&
      inKey(minorScale(key).type.intervals.map((i) => i.semitones))) ||
    inKey(MAJOR_SCALE_SEMITONES)
  )
}

// A note nobody wrote down as a degree of a key, by its usual name there.
export function usualDegree(
  note: PitchClass,
  key: PitchClass,
  mode: Mode,
): ChordInterval {
  const semitones = pitchClass(note - key)
  const degree =
    ownDegree(semitones, key, mode) || (OUTSIDE_DEGREES[semitones] ?? 1)
  return { semitones, degree }
}

// A written note as a degree of a key, progressionInKey's other way round. A
// note of the key gets its degree however it was written (G♯ in C minor is ♭6);
// any other keeps its letter, so F♯ in C is ♯4 and G♭ is ♭5.
export function degreeInKey(
  note: NoteSpelling,
  key: PitchClass,
  mode: Mode,
): ChordInterval {
  const semitones = pitchClass(note.pc - key)
  const own = ownDegree(semitones, key, mode)
  if (own > 0) return { semitones, degree: own }
  const tonic = keyTonic(key, mode)
  const steps = LETTERS.indexOf(note.letter) - LETTERS.indexOf(tonic.letter)
  const written = ((steps + 7) % 7) + 1
  const natural = MAJOR_SCALE_SEMITONES[written - 1] ?? 0
  return {
    semitones,
    degree:
      Math.abs(semitones - natural) === 1
        ? written
        : (OUTSIDE_DEGREES[semitones] ?? 1),
  }
}
