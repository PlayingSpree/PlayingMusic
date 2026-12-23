import { MIDDLE_C, pitchClass } from './notes'
import type { Chord } from './chordTypes'
import type { Scale } from './scaleTypes'
import { getScaleShape } from './scaleShapes'
import { realizeScale } from './realize'
import {
  scaleKeySignatureTonic,
  spellMidiNote,
  spellRoot,
  spellScale,
  spellVoicing,
  vexflowKeySpec,
  writtenKeySignature,
  type NoteSpelling,
  type SpelledNote,
} from './spelling'

// Grand-staff layout for a concrete voicing (PIANO.md §3.4/§3.5): the pure
// half of the Phase 8 staff. The VexFlow component consumes this without any
// spelling math of its own, so the "third of B major is D♯" class of logic
// stays unit-testable here.

export type Clef = 'treble' | 'bass'

// One note ready for VexFlow: `key` is its letter+accidental/octave spec
// ("e#/5" — the octave follows the letter, so C♭5 sounds as B4), and
// `accidental` is the glyph to attach (null = natural, no glyph drawn;
// 'n' = courtesy natural, only reachable when a key signature is active
// and this letter's signature accidental doesn't apply to this note).
export interface StaffNote {
  key: string
  accidental: '#' | '##' | 'b' | 'bb' | 'n' | null
}

export interface GrandStaffLayout {
  treble: StaffNote[]
  bass: StaffNote[]
  // The VexFlow key to draw, or null for none.
  keySignature: string | null
}

// VexFlow renders up to double accidentals; anything wilder (reachable only
// through pathological custom chord data) is respelled from the default root
// policy, which never exceeds a single accidental.
function renderable(note: SpelledNote): SpelledNote {
  if (Math.abs(note.accidental) <= 2) return note
  return spellMidiNote(note.midi, spellRoot(pitchClass(note.midi)))
}

// `inForce` says what is already on the note's line or space, from the key
// signature (§3.5 option) or earlier in the bar: a glyph is drawn only for
// what differs — nothing when it matches, a natural when the note is plain
// but its line is altered, otherwise the note's own sharps/flats.
function toStaffNote(
  spelled: SpelledNote,
  inForce: (note: SpelledNote) => number,
): StaffNote {
  const note = renderable(spelled)
  const marks =
    note.accidental > 0
      ? '#'.repeat(note.accidental)
      : note.accidental < 0
        ? 'b'.repeat(-note.accidental)
        : ''
  const noteKey = `${note.letter.toLowerCase()}${marks}/${note.octave}`
  if (note.accidental === inForce(note)) {
    return { key: noteKey, accidental: null }
  }
  if (note.accidental === 0) {
    return { key: noteKey, accidental: 'n' }
  }
  return { key: noteKey, accidental: marks as StaffNote['accidental'] }
}

// Notes below middle C sit on the bass stave, middle C and above on the
// treble — the natural reading for examples realized near middle C (§3.4).
// `root` is the root as the prompt names it, and the notes follow it, so the
// staff never disagrees with the name above it (§3.5). The signature is that
// root's major key too, or that of the key the chord is played in when it has
// one (`signatureTonic`) — unless no such key is written (D♯ major would take
// nine sharps), when the accidentals are written out instead.
export function grandStaffLayout(
  chord: Chord,
  notes: readonly number[],
  root: NoteSpelling = spellRoot(chord.root),
  withKeySignature = false,
  signatureTonic: NoteSpelling = root,
): GrandStaffLayout {
  const signature = withKeySignature
    ? writtenKeySignature(signatureTonic)
    : null
  const layout: GrandStaffLayout = {
    treble: [],
    bass: [],
    keySignature: signature === null ? null : vexflowKeySpec(signatureTonic),
  }
  for (const spelled of spellVoicing(chord, notes, root)) {
    const clef = spelled.midi < MIDDLE_C ? layout.bass : layout.treble
    clef.push(toStaffNote(spelled, ({ letter }) => signature?.get(letter) ?? 0))
  }
  return layout
}

// A scale prompt's staff (§3.6, §7.3): whatever the shape, the one-octave
// ascending line in the treble clef near middle C, spelled by degree. With
// the key-signature setting on, `keySignature` is the VexFlow key to draw —
// the relative major's for a minor scale, none where that isn't written — and
// the raised degrees of harmonic/melodic minor keep their accidentals. The
// line is one bar, so an accidental holds for a later note on the same line:
// the blues scale's 5 after its ♭5 takes a natural.
export interface ScaleStaffLine {
  notes: StaffNote[]
  keySignature: string | null
}

export function scaleStaffLine(
  scale: Scale,
  withKeySignature: boolean,
): ScaleStaffLine {
  const spellings = spellScale(scale)
  const signatureTonic = scaleKeySignatureTonic(scale)
  const signature = withKeySignature
    ? writtenKeySignature(signatureTonic)
    : null
  const inBar = new Map<string, number>()
  const notes = realizeScale(scale, getScaleShape('up-1')).map((midi, i) => {
    const spelling = spellings[i % spellings.length]
    if (!spelling) throw new Error(`No spelling for scale note ${i}`)
    return toStaffNote(spellMidiNote(midi, spelling), (note) => {
      const line = `${note.letter}${note.octave}`
      const inForce = inBar.get(line) ?? signature?.get(note.letter) ?? 0
      inBar.set(line, note.accidental)
      return inForce
    })
  })
  return {
    notes,
    keySignature: signature === null ? null : vexflowKeySpec(signatureTonic),
  }
}
