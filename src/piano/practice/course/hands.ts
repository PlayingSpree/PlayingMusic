import {
  formatSpelling,
  pitchClass,
  type NoteSpelling,
  type PitchClass,
} from '../../theory'
import { songChordLabel } from '../song'
import type { CourseChord } from './chords'
import { toneSpelling, type LaidNote } from './layOut'
import type { Play } from './patterns'

// Where the app puts a chord on the keyboard, to play it and to show it. Only an
// example: the judge takes any inversion, and the left hand in any octave.

// Each hand's lowest key. An octave up from it holds every chord, and since each
// note goes to its one place in that octave, neighbouring chords lie close
// together. The left hand stays below the right.
const LEFT_FROM = 41
const RIGHT_FROM = 60

const from = (low: number, pc: PitchClass) => low + pitchClass(pc - low)

// The right hand's tones, from the chord's root. A chord of four notes leaves
// the root to the left hand, as the course plays it, unless a note was added to
// it or another one is in the bass.
export function rightHandTones(chord: CourseChord): PitchClass[] {
  const { type, root } = chord.chord
  const intervals = [...type.intervals, ...(chord.added ?? [])]
  const rootless = type.intervals.length > 3 && chord.bass.pc === root
  return (rootless ? intervals.slice(1) : intervals).map(({ semitones }) =>
    pitchClass(root + semitones),
  )
}

export function rightHandNotes(chord: CourseChord): number[] {
  return rightHandTones(chord)
    .map((pc) => from(RIGHT_FROM, pc))
    .sort((a, b) => a - b)
}

export function leftHandNote(chord: CourseChord): number {
  return from(LEFT_FROM, chord.bass.pc)
}

export function notesToPlay({ play, hand, chord }: LaidNote): number[] {
  if (typeof play !== 'string') {
    // Octaves are counted from the low root, whichever hand it is. The bass of a
    // slash chord goes where any bass does.
    const root = from(LEFT_FROM, chord.root.pc)
    return play.map((tone) => {
      const { pc } = toneSpelling(tone, chord, hand)
      const isBass = hand === 'lh' && tone.tone === 'root'
      return (isBass ? leftHandNote(chord) : from(root, pc)) + 12 * tone.octave
    })
  }
  const notes = rightHandNotes(chord)
  if (play === 'chord') return notes
  return play === 'lowest' ? notes.slice(0, 1) : notes.slice(1)
}

const slash = ({ root, bass }: CourseChord) =>
  bass.pc === root.pc ? '' : `/${formatSpelling(bass)}`

export function courseChordLabel(chord: CourseChord): string {
  const added = (chord.added ?? []).map(({ degree }) => `add${degree}`).join('')
  const name = songChordLabel(chord.root, chord.chord.type.id)
  return `${name}${added}${slash(chord)}`
}

// The notes a tone pattern names, as the grid shows them.
export function playLabel(
  play: Exclude<Play, string>,
  chord: CourseChord,
  hand: LaidNote['hand'],
): string {
  const names: NoteSpelling[] = play.map((t) => toneSpelling(t, chord, hand))
  return names.map(formatSpelling).join(' ')
}
