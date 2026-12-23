import {
  namedChord,
  pitchClass,
  spellingOf,
  type ChordInterval,
  type ChordTypeId,
  type NamedChord,
} from '../../theory'
import { FIXED_TONES } from './patterns'

// The chords the course teaches, spelled as it spells them. Some of its shapes
// are its own way of playing a chord, so they are kept here and not among the
// app's chord types.

export interface CourseChord extends NamedChord {
  // Played inside the right hand's chord besides its own tones: add2 and the like.
  added?: readonly ChordInterval[]
  // Another set of notes the right hand may play instead, in any inversion.
  alsoRight?: readonly ChordInterval[]
  // The right hand's shape that is asked for. Without one any will do.
  shape?: Shape
  // Where the app puts the right hand, where that isn't left to it.
  hand?: readonly number[]
}

// The course's names for the inversions of a triad, by where the root lies.
export type Shape = 'root' | 'middle' | 'backwards'

const { second, fourth, flatSeventh } = FIXED_TONES

// One type on many roots: chords('min', 'D E A').
const chords = (
  typeId: ChordTypeId,
  roots: string,
  more: Pick<CourseChord, 'added' | 'alsoRight'> = {},
): CourseChord[] =>
  roots
    .split(' ')
    .map((name) => ({ ...namedChord(spellingOf(name), typeId), ...more }))

// One chord over many basses.
const over = (root: string, basses: string): CourseChord[] =>
  basses
    .split(' ')
    .map((bass) => namedChord(spellingOf(root), 'maj', spellingOf(bass)))

export const C_FAMILY: readonly CourseChord[] = [
  ...chords('maj', 'C'),
  ...chords('min', 'D E'),
  ...chords('maj', 'F G'),
  ...chords('min', 'A'),
  ...chords('dim', 'B'),
]
export const FOUR_MORE_MAJORS = chords('maj', 'D E A B♭')

// The right hand leaves the root to the left and plays the seventh or sixth in
// its place, which holds for any chord with a root in the bass.
export const SEVENTHS: readonly CourseChord[] = [
  ...chords('maj7', 'C F G B♭ D E A'),
  ...chords('dom7', 'C F G B♭ D E A'),
  ...chords('min7', 'D E A'),
]
export const SIXTHS: readonly CourseChord[] = [
  ...chords('maj6', 'C F G B♭ D E A'),
  ...chords('min6', 'D E A'),
]
export const ADD_TWOS = chords('maj', 'C F G A B♭ D', { added: [second] })

// Basses running down from the root, a scale step at a time.
export const SLASH_CHORDS: readonly CourseChord[] = [
  ...over('C', 'B A G'),
  ...over('F', 'E D C'),
  ...over('G', 'F E D'),
]

export const B_CHORDS: readonly CourseChord[] = [
  ...chords('min', 'B♭'),
  ...chords('maj', 'B'),
  ...chords('min', 'B'),
]
export const SIX_NEW_CHORDS: readonly CourseChord[] = [
  ...chords('min', 'C F G'),
  ...chords('maj', 'D♭ E♭ A♭'),
]
export const F_SHARP_CHORDS: readonly CourseChord[] = [
  ...chords('maj', 'F♯'),
  ...chords('min', 'F♯'),
]
export const LAST_MINORS = chords('min', 'C♯ D♯ G♯')

// The major chord two keys below the root, over the root: its notes are the
// root's flat seventh, ninth and eleventh. It stands for all four chords.
export const BLUFF: readonly ChordInterval[] = [flatSeventh, second, fourth]
const BLUFF_ROOTS = 'C D F G B♭'
export const BLUFFED_CHORDS: readonly CourseChord[] = (
  ['dom9', 'dom11', 'sus2', 'sus4'] as const
).flatMap((typeId) => chords(typeId, BLUFF_ROOTS, { alsoRight: BLUFF }))

// The four diminished chords a minor third apart lie in one shape, so three
// shapes hold all twelve. The chord's own three notes are right, and so is the
// whole shape.
export const DIMINISHED_SHAPES: readonly (readonly CourseChord[])[] = [
  'C E♭ F♯ A',
  'D♭ E G B♭',
  'D F A♭ B',
].map((roots) =>
  chords('dim', roots, {
    alsoRight: [
      { semitones: 0, degree: 1 },
      { semitones: 3, degree: 3 },
      { semitones: 6, degree: 5 },
      { semitones: 9, degree: 7 },
    ],
  }),
)

// Four notes in one hand, two of them side by side: the fifth at the bottom, and
// the added note inside.
const CLUSTER_FROM = 60
export const CLUSTER_CHORDS: readonly CourseChord[] = [
  ...chords('maj6', 'C F'),
  ...chords('maj7', 'F'),
  ...chords('min', 'A', { added: [second] }),
  ...chords('maj', 'F', { added: [second] }),
].map((chord) => {
  const { intervals } = chord.chord.type
  const pcs = [...intervals, ...(chord.added ?? [])].map(
    ({ semitones }) => chord.root.pc + semitones,
  )
  const fifth = chord.root.pc + (intervals[2]?.semitones ?? 0)
  const low = CLUSTER_FROM + pitchClass(fifth - CLUSTER_FROM)
  const hand = pcs.map((pc) => low + pitchClass(pc - low))
  return { ...chord, hand: hand.sort((a, b) => a - b) }
})

export const SHAPE_VOICINGS: Record<Shape, string> = {
  root: 'root-position',
  middle: 'second-inversion',
  backwards: 'first-inversion',
}

// Round the circle of fifths, the hand barely moving: the two shapes take turns.
export interface CircleDrill {
  chords: readonly CourseChord[]
  shapes: readonly [Shape, Shape]
}

const drills = (
  list: readonly CourseChord[],
  ...shapes: (readonly [Shape, Shape])[]
): CircleDrill[] => shapes.map((pair) => ({ chords: list, shapes: pair }))

const FAMILY_CIRCLE: readonly CourseChord[] = [
  ...chords('maj', 'C F'),
  ...chords('dim', 'B'),
  ...chords('min', 'E A D'),
  ...chords('maj', 'G C'),
]
const ALL_TWELVE = 'E A D G C F B♭ E♭ A♭ D♭ F♯ B'

export const FAMILY_DRILLS = drills(
  FAMILY_CIRCLE,
  ['middle', 'root'],
  ['root', 'middle'],
  ['middle', 'backwards'],
  ['backwards', 'root'],
)
export const SEVEN_MAJORS_DRILLS = drills(
  chords('maj', 'E A D G C F B♭'),
  ['root', 'middle'],
  ['backwards', 'root'],
  ['middle', 'backwards'],
)
export const ALL_TWELVE_DRILLS = (
  [
    ['root', 'middle'],
    ['backwards', 'root'],
    ['middle', 'backwards'],
  ] as const
).flatMap((pair) => [
  ...drills(chords('maj', ALL_TWELVE), pair),
  // Sharps where the lesson on these minors has them.
  ...drills(chords('min', 'E A D G C F B♭ D♯ G♯ C♯ F♯ B'), pair),
])
