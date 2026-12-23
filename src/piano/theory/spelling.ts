import { pitchClass, type PitchClass } from './notes'
import { chordPitchClasses, type Chord, type ChordInterval } from './chordTypes'
import type { Scale } from './scaleTypes'

// Notation spelling (PIANO.md §3.5): pitch classes alone can't drive the
// staff — the third of B major is D♯, not E♭. Letters and accidentals are
// derived from the root's letter plus each interval's scale degree.

export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const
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

// What a key may be called: a black one by its sharp or its flat, a white one
// by its usual name alone.
function rootNames(root: PitchClass): NoteSpelling[] {
  const usual = spellRoot(root)
  if (usual.accidental === 0) return [usual]
  return LETTERS.flatMap((letter, i): NoteSpelling[] => {
    const accidental = signedPcDelta(usual.pc - (LETTER_PCS[i] ?? 0))
    return Math.abs(accidental) === 1
      ? [{ letter, accidental, pc: usual.pc }]
      : []
  })
}

// The names a chord may be asked by (§3.5): only those that write every note
// of it with at most one accidental. D♯ maj would need F𝄪, so it is E♭ maj.
export function chordRootNames(chord: Chord): NoteSpelling[] {
  return rootNames(chord.root).filter((name) =>
    spellChord(chord, name).every((tone) => Math.abs(tone.accidental) <= 1),
  )
}

// A note `steps` semitones from a written one, named to be told apart from it:
// a white key plainly, a black one on the same letter a half step off (E♭ for E)
// and on the next one a whole step off (E♭ for D♭, never D♯), or on the other of
// the two where that takes more than one accidental.
export function spellBeside(note: NoteSpelling, steps: number): NoteSpelling {
  const pc = pitchClass(note.pc + steps)
  const white = LETTER_PCS.indexOf(pc)
  const at = white === -1 ? LETTERS.indexOf(note.letter) : white
  const next = at + Math.sign(steps)
  const letters =
    Math.abs(steps) === 2 && white === -1 ? [next, at] : [at, next]
  for (const letterIndex of letters) {
    const letter = LETTERS[(letterIndex + 7) % 7]
    const naturalPc = LETTER_PCS[(letterIndex + 7) % 7]
    if (letter === undefined || naturalPc === undefined) continue
    const accidental = signedPcDelta(pc - naturalPc)
    if (Math.abs(accidental) <= 1) return { letter, accidental, pc }
  }
  return spellRoot(pc)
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

export const MAJOR_SCALE_SEMITONES = [0, 2, 4, 5, 7, 9, 11] as const

// The name whose key has the fewest accidentals — D♭ major (5♭) over C♯ (7♯),
// C♯ minor (4♯) over D♭ — and, six against six, the usual name of the root:
// F♯ major, E♭ minor. `relativeMajor` is where the key's major tonic stands
// above the root.
function spellTonic(
  root: PitchClass,
  relativeMajor: ChordInterval,
): NoteSpelling {
  const accidentals = (name: NoteSpelling) =>
    [
      ...keySignatureAlterations(spellChordTone(name, relativeMajor)).values(),
    ].reduce((sum, alteration) => sum + Math.abs(alteration), 0)
  return rootNames(root).reduce(
    (best, name) => (accidentals(name) < accidentals(best) ? name : best),
    spellRoot(root),
  )
}

export function spellMajorKeyTonic(key: PitchClass): NoteSpelling {
  return spellTonic(key, { semitones: 0, degree: 1 })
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

// The major tonic a key signature belongs to, by its sharps (flats below 0), as
// written music gives it.
export function spellSignatureTonic(fifths: number): NoteSpelling {
  const place = Math.min(7, Math.max(-7, fifths)) + 1
  const letter = 'FCGDAEB'[((place % 7) + 7) % 7] as Letter
  const accidental = Math.floor(place / 7)
  const natural = LETTER_PCS[LETTERS.indexOf(letter)] ?? 0
  return { letter, accidental, pc: pitchClass(natural + accidental) }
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
// isn't the major key's own: E♭ minor's relative major is G♭, which is
// otherwise named F♯ (§3.6).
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

// The same, where such a signature is written at all: D♯ major would take nine
// sharps, two of them double.
export function writtenKeySignature(
  tonic: NoteSpelling,
): ReadonlyMap<Letter, number> | null {
  const alterations = keySignatureAlterations(tonic)
  return [...alterations.values()].every((a) => Math.abs(a) <= 1)
    ? alterations
    : null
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

// Scale spelling (PIANO.md §3.6): strictly by degree, so harmonic and melodic
// minor can need a double sharp (G♯ harmonic minor's F𝄪). Tonics follow the
// key with the fewest accidentals: C♯ F♯ G♯ E♭ B♭ minor, where the chord root
// policy would give A♭ minor, seven flats.
export function spellScaleTonic(scale: Scale): NoteSpelling {
  return spellTonic(scale.root, scale.type.relativeMajor)
}

// One spelling per scale note, tonic first. A note with two degrees takes the
// one with fewer accidentals, its first on a tie: E♭ blues has A, not B𝄫.
export function spellScale(scale: Scale): NoteSpelling[] {
  const tonic = spellScaleTonic(scale)
  return scale.type.intervals.map(({ semitones, degree, orDegree }) => {
    const usual = spellChordTone(tonic, { semitones, degree })
    if (orDegree === undefined) return usual
    const other = spellChordTone(tonic, { semitones, degree: orDegree })
    return Math.abs(other.accidental) < Math.abs(usual.accidental)
      ? other
      : usual
  })
}

// "E♭ major", "G♯ harmonic minor" (§7.3).
export function scaleDisplayName(scale: Scale): string {
  return `${formatSpelling(spellScaleTonic(scale))} ${scale.type.name}`
}

// The major tonic whose signature a scale is drawn under (§3.6): its own for
// a major scale, the relative major's otherwise — harmonic and melodic
// minor's raised degrees then appear as accidentals, as in print.
export function scaleKeySignatureTonic(scale: Scale): NoteSpelling {
  return spellChordTone(spellScaleTonic(scale), scale.type.relativeMajor)
}
