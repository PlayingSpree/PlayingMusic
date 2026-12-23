import {
  nearestShapes,
  pitchClass,
  rankShapes,
  type CloseShape,
  type PitchClass,
} from '../../theory'
import { SMOOTH_WANDER } from '../smooth'
import type { CourseChord, Shape } from './chords'

// Chords in the shape the course asks for (PIANO.md §6.11): its inversions
// lesson, and its drills round the circle of fifths. Which shape is nearest is
// theory/nearest.ts's to say; the shapes of a drill are the course's own.

// By the chord tone at the bottom, as inversions are counted.
const SHAPES: readonly Shape[] = ['root', 'backwards', 'middle']
export const ALL_SHAPES: readonly Shape[] = ['root', 'middle', 'backwards']

const inversionOf = (shape: Shape) => SHAPES.indexOf(shape)

// The note the asked shape has at the bottom; null when any will do.
export function askedBottom({ chord, shape }: CourseChord): PitchClass | null {
  if (shape === undefined) return null
  const tone = chord.type.intervals[inversionOf(shape)]
  return tone ? pitchClass(chord.root + tone.semitones) : null
}

// The lowest a right hand is put, above any bass and its fifth.
const LOWEST = 60

const middleOf = (notes: readonly number[]) =>
  notes.reduce((sum, note) => sum + note, 0) / notes.length

const named = (chord: CourseChord, { notes, inversion }: CloseShape) => ({
  ...chord,
  shape: SHAPES[inversion] ?? 'root',
  hand: notes,
})

// All of them moved by the same octaves, so that none lies too low.
function placed(chords: readonly CourseChord[]): CourseChord[] {
  const lowest = Math.min(...chords.flatMap(({ hand = [] }) => hand))
  const by = 12 * Math.ceil((LOWEST - lowest) / 12)
  return chords.map((chord) => ({
    ...chord,
    ...(chord.hand && { hand: chord.hand.map((note) => note + by) }),
  }))
}

// Each in the shape asked, as near to the one before as that shape comes.
export function inShapes(
  chords: readonly CourseChord[],
  shapes: readonly Shape[], // in turn
): CourseChord[] {
  let from: readonly number[] = [LOWEST]
  return placed(
    chords.map((chord, i) => {
      const wanted = inversionOf(shapes[i % shapes.length] ?? 'root')
      const shape = rankShapes(from, chord.chord).find(
        ({ inversion }) => inversion === wanted,
      )
      if (shape === undefined) return chord
      from = shape.notes
      return named(chord, shape)
    }),
  )
}

// Each in the shape nearest to the one before. Round and round, that alone walks
// off along the keyboard, so where it would take the hand too far from where it
// began, the nearest that doesn't is asked for instead.
export function inNearestShapes(
  bars: readonly (readonly CourseChord[])[],
  first: Shape,
): CourseChord[][] {
  let from: readonly number[] | null = null
  let home = 0
  const next = ({ chord }: CourseChord): CloseShape | undefined => {
    if (from === null) {
      const wanted = inversionOf(first)
      return rankShapes([LOWEST], chord).find((s) => s.inversion === wanted)
    }
    const inReach = ({ notes }: CloseShape) =>
      Math.abs(middleOf(notes) - home) <= SMOOTH_WANDER
    return (
      nearestShapes(from, chord).find(inReach) ??
      rankShapes(from, chord).find(inReach)
    )
  }
  const chords = placed(
    bars.flat().map((chord) => {
      const shape = next(chord)
      if (shape === undefined) return chord
      if (from === null) home = middleOf(shape.notes)
      from = shape.notes
      return named(chord, shape)
    }),
  )
  let at = 0
  return bars.map((bar) => chords.slice(at, (at += bar.length)))
}
