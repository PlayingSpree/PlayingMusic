import { pitchClass, type PitchClass } from './notes'
import { chordPitchClasses, type Chord, type ChordInterval } from './chordTypes'
import type { Scale } from './scaleTypes'

// Notation spelling (PIANO.md §3.5): pitch classes alone can't drive the
// staff — the third of B major is D♯, not E♭. Letters and accidentals are
// derived from the root's letter plus each interval's scale degree.

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const
const LETTER_PCS: readonly PitchClass[] = [0, 2, 4, 5, 7, 9, 11]

export type Letter = (typeof LETTERS)[number]

export interface NoteSpelling {
  letter: Letter
  accidental: number // semitones from the natural letter: -1 = ♭, +1 = ♯
  pc: PitchClass
}

// Default root policy: C C♯ D E♭ E F F♯ G A♭ A B♭ B (conventional mixed
// sharps/flats). The diatonic preset spells roots from its key instead —
// see spellMajorScaleDegree below.
const ROOT_POLICY: readonly (readonly [Letter, number])[] = [
  ['C', 0],
  ['C', 1],
  ['D', 0],
  ['E', -1],
  ['E', 0],
  ['F', 0],
  ['F', 1],
  ['G', 0],
  ['A', -1],
  ['A', 0],
  ['B', -1],
  ['B', 0],
]

export function spellRoot(pc: PitchClass): NoteSpelling {
  const entry = ROOT_POLICY[pitchClass(pc)]
  if (!entry) throw new Error(`Invalid pitch class: ${pc}`)
  const [letter, accidental] = entry
  return { letter, accidental, pc: pitchClass(pc) }
}

// Smallest signed semitone distance from a letter's natural pitch class to
// the target — keeps accidentals minimal (D♯, not E♭♭♭...).
function signedPcDelta(delta: number): number {
  return (((((delta % 12) + 12) % 12) + 6) % 12) - 6
}

export function spellChordTone(
  root: NoteSpelling,
  interval: ChordInterval,
): NoteSpelling {
  const rootLetterIndex = LETTERS.indexOf(root.letter)
  const letterIndex = (rootLetterIndex + interval.degree - 1) % 7
  const letter = LETTERS[letterIndex]
  const naturalPc = LETTER_PCS[letterIndex]
  if (letter === undefined || naturalPc === undefined) {
    throw new Error(`Invalid interval degree: ${interval.degree}`)
  }
  const pc = pitchClass(root.pc + interval.semitones)
  return { letter, accidental: signedPcDelta(pc - naturalPc), pc }
}

// One spelling per chord tone, in interval order (root first), from the root
// as the prompt names it — the diatonic preset spells its own (§3.5).
export function spellChord(
  chord: Chord,
  root: NoteSpelling = spellRoot(chord.root),
): NoteSpelling[] {
  return chord.type.intervals.map((interval) => spellChordTone(root, interval))
}

// The names a chord on a black key may be asked by, sharp and flat (§3.5) —
// only those that write every note of it with at most one accidental: D♯ maj
// would need F𝄪, so it is E♭ maj alone. A white key has just its usual name.
export function chordRootNames(chord: Chord): NoteSpelling[] {
  const usual = spellRoot(chord.root)
  if (usual.accidental === 0) return [usual]
  return LETTERS.flatMap((letter, i): NoteSpelling[] => {
    const accidental = signedPcDelta(usual.pc - (LETTER_PCS[i] ?? 0))
    return Math.abs(accidental) === 1
      ? [{ letter, accidental, pc: usual.pc }]
      : []
  }).filter((name) =>
    spellChord(chord, name).every((tone) => Math.abs(tone.accidental) <= 1),
  )
}

export function formatSpelling(spelling: NoteSpelling): string {
  const { letter, accidental } = spelling
  const mark = accidental > 0 ? '♯'.repeat(accidental) : '♭'.repeat(-accidental)
  return `${letter}${mark}`
}

// The other way round, for data written with note names: 'E♭', 'F♯'.
export function spellingOf(name: string): NoteSpelling {
  const [, letter, marks] = /^([A-G])(♭*|♯*)$/.exec(name) ?? []
  const naturalPc = LETTER_PCS[LETTERS.indexOf(letter as Letter)]
  if (naturalPc === undefined || marks === undefined) {
    throw new Error(`Not a note name: ${name}`)
  }
  const accidental = marks.startsWith('♭') ? -marks.length : marks.length
  return {
    letter: letter as Letter,
    accidental,
    pc: pitchClass(naturalPc + accidental),
  }
}

// Major-key tonic policy: conventional key names preferring the smaller
// signature — D♭ (5♭) over C♯ (7♯); F♯ kept over G♭ (6 accidentals either
// way, matching the default root policy's sharp choice).
const KEY_TONIC_POLICY: readonly (readonly [Letter, number])[] = [
  ['C', 0],
  ['D', -1],
  ['D', 0],
  ['E', -1],
  ['E', 0],
  ['F', 0],
  ['F', 1],
  ['G', 0],
  ['A', -1],
  ['A', 0],
  ['B', -1],
  ['B', 0],
]

export const MAJOR_SCALE_SEMITONES = [0, 2, 4, 5, 7, 9, 11] as const

export function spellMajorKeyTonic(key: PitchClass): NoteSpelling {
  const entry = KEY_TONIC_POLICY[pitchClass(key)]
  if (!entry) throw new Error(`Invalid pitch class: ${key}`)
  const [letter, accidental] = entry
  return { letter, accidental, pc: pitchClass(key) }
}

// The diatonic root at a major-scale degree (0 = tonic … 6 = leading tone),
// spelled from the key (§3.5): the 3rd degree of B major is D♯, never E♭.
export function spellMajorScaleDegree(
  key: PitchClass,
  degreeIndex: number,
): NoteSpelling {
  const semitones = MAJOR_SCALE_SEMITONES[degreeIndex]
  if (semitones === undefined) {
    throw new Error(`Invalid major-scale degree index: ${degreeIndex}`)
  }
  const tonic = spellMajorKeyTonic(key)
  const letterIndex = (LETTERS.indexOf(tonic.letter) + degreeIndex) % 7
  const letter = LETTERS[letterIndex]
  const naturalPc = LETTER_PCS[letterIndex]
  if (letter === undefined || naturalPc === undefined) {
    throw new Error(`Invalid letter index: ${letterIndex}`)
  }
  const pc = pitchClass(key + semitones)
  return { letter, accidental: signedPcDelta(pc - naturalPc), pc }
}

export function keyDisplayName(key: PitchClass): string {
  return `${formatSpelling(spellMajorKeyTonic(key))} major`
}

// The accidental a major key's signature applies to each letter (0 = no
// sharp/flat on the staff for that letter). Derived from the key's 7
// diatonic degrees — a major scale touches every letter exactly once.
export function keySignatureAlteration(
  key: PitchClass,
  letter: Letter,
): number {
  return keySignatureAlterations(spellMajorKeyTonic(key)).get(letter) ?? 0
}

// The same, from a spelled major tonic — needed where the tonic's spelling
// isn't the major-key policy's: E♭ minor's relative major is G♭, which the
// policy would name F♯ (§3.6).
export function keySignatureAlterations(
  tonic: NoteSpelling,
): ReadonlyMap<Letter, number> {
  const byLetter = new Map<Letter, number>()
  MAJOR_SCALE_SEMITONES.forEach((semitones, i) => {
    const spelling = spellChordTone(tonic, { semitones, degree: i + 1 })
    byLetter.set(spelling.letter, spelling.accidental)
  })
  return byLetter
}

// VexFlow's Stave.addKeySignature() string for a spelled major tonic.
export function vexflowKeySpec(tonic: NoteSpelling): string {
  const mark = tonic.accidental > 0 ? '#' : tonic.accidental < 0 ? 'b' : ''
  return `${tonic.letter}${mark}`
}

// Prompt display name (PIANO.md §3.4): root + type id only — the voicing
// being drilled is shown separately, never folded into a slash-chord name.
// Diatonic prompts pass their key-derived root spelling (§3.5).
export function chordDisplayName(
  chord: Chord,
  root: NoteSpelling = spellRoot(chord.root),
): string {
  return `${formatSpelling(root)} ${chord.type.id}`
}

// A concrete note on the staff. The octave follows the *letter*, not the
// sounding pitch: C♭4 is MIDI 59, B♯3 is MIDI 60.
export interface SpelledNote extends NoteSpelling {
  midi: number
  octave: number
}

export function spellMidiNote(
  midi: number,
  spelling: NoteSpelling,
): SpelledNote {
  return {
    ...spelling,
    midi,
    octave: Math.floor((midi - spelling.accidental) / 12) - 1,
  }
}

// Spells a voicing's notes using the chord's tone spellings; notes outside
// the chord (possible with strict extra notes off) fall back to the default
// root policy.
export function spellVoicing(
  chord: Chord,
  notes: readonly number[],
  root?: NoteSpelling,
): SpelledNote[] {
  const byPc = new Map<PitchClass, NoteSpelling>()
  const spellings = spellChord(chord, root)
  chordPitchClasses(chord).forEach((pc, i) => {
    const spelling = spellings[i]
    if (spelling && !byPc.has(pc)) byPc.set(pc, spelling)
  })
  return notes.map((midi) => {
    const pc = pitchClass(midi)
    return spellMidiNote(midi, byPc.get(pc) ?? spellRoot(pc))
  })
}

// Scale spelling (PIANO.md §3.6): strictly by degree, each letter once, so
// harmonic and melodic minor can need a double sharp (G♯ harmonic minor's
// F𝄪). Tonics follow the key with the fewest accidentals — major scales the
// major-key policy above, minor scales this one: C♯ F♯ G♯ E♭ B♭ minor. The
// six-each tie at pc 3 goes to E♭ minor, the one met in print; the chord
// root policy would give A♭ minor, seven flats, at pc 8.
const MINOR_KEY_TONIC_POLICY: readonly (readonly [Letter, number])[] = [
  ['C', 0],
  ['C', 1],
  ['D', 0],
  ['E', -1],
  ['E', 0],
  ['F', 0],
  ['F', 1],
  ['G', 0],
  ['G', 1],
  ['A', 0],
  ['B', -1],
  ['B', 0],
]

export function spellScaleTonic(scale: Scale): NoteSpelling {
  if (scale.type.tonality === 'major') return spellMajorKeyTonic(scale.root)
  const entry = MINOR_KEY_TONIC_POLICY[pitchClass(scale.root)]
  if (!entry) throw new Error(`Invalid pitch class: ${scale.root}`)
  const [letter, accidental] = entry
  return { letter, accidental, pc: pitchClass(scale.root) }
}

// One spelling per scale degree, tonic first.
export function spellScale(scale: Scale): NoteSpelling[] {
  const tonic = spellScaleTonic(scale)
  return scale.type.intervals.map((interval) => spellChordTone(tonic, interval))
}

// "E♭ major", "G♯ harmonic minor" (§7.3).
export function scaleDisplayName(scale: Scale): string {
  return `${formatSpelling(spellScaleTonic(scale))} ${scale.type.name}`
}

// The major tonic whose signature a scale is drawn under (§3.6): its own for
// a major scale, the relative major's for every minor form — harmonic and
// melodic minor's raised degrees then appear as accidentals, as in print.
export function scaleKeySignatureTonic(scale: Scale): NoteSpelling {
  const tonic = spellScaleTonic(scale)
  if (scale.type.tonality === 'major') return tonic
  return spellChordTone(tonic, { semitones: 3, degree: 3 })
}
