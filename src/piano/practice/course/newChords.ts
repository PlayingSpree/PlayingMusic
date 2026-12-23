import type { CourseChord } from './chords'
import { courseChordName, leftHandNote, rightHandTones } from './hands'
import type { Lesson } from './lessons'
import { ALL_SHAPES, inNearestShapes, inShapes } from './shapes'

// What a lesson on chords teaches (PIANO.md §6.11): the chords one by one, and
// those that then go round in a rhythm.

export interface NewChords {
  chords: readonly CourseChord[]
  loop: readonly CourseChord[]
}

// The same keys under another name.
const isSamePlay = (a: CourseChord, b: CourseChord) =>
  a.bass.pc === b.bass.pc && isSameHand(a, b)

const isSameHand = (a: CourseChord, b: CourseChord) => {
  const [one, other] = [a, b].map((chord) =>
    rightHandTones(chord)
      .sort((x, y) => x - y)
      .join(),
  )
  return one === other
}

export function newChords(
  lesson: Lesson,
  first: readonly CourseChord[], // the four every rhythm is learned on
  drill: readonly CourseChord[], // one round of what will be played
): NewChords {
  if (lesson.kind === 'circle') return { chords: drill, loop: drill }
  if (lesson.kind !== 'chords') return { chords: [], loop: first }
  if (lesson.inversions) {
    return {
      chords: lesson.chords.flatMap((chord) =>
        ALL_SHAPES.flatMap((shape) => inShapes([chord], [shape])),
      ),
      loop: inNearestShapes([first], 'root').flat(),
    }
  }
  // Each once, under a name of its own in turn: a C9, then a D11.
  const plays: CourseChord[][] = []
  for (const chord of lesson.chords) {
    const same = plays.find(([one]) => one && isSamePlay(one, chord))
    if (same) same.push(chord)
    else plays.push([chord])
  }
  const chords = plays.flatMap((names, i) => names[i % names.length] ?? [])
  return { chords, loop: chords }
}

// The lesson's other chords that the same right hand plays: under the same bass,
// or under others.
export function sameHand(
  chord: CourseChord,
  { chords }: { chords: readonly CourseChord[] },
): { sameBass: boolean; names: readonly string[] } {
  // Only for the chords whose shape stands for several.
  const others = chord.alsoRight
    ? chords.filter(
        (other) =>
          isSameHand(chord, other) &&
          courseChordName(other) !== courseChordName(chord),
      )
    : []
  return {
    sameBass: others.some((o) => leftHandNote(o) === leftHandNote(chord)),
    names: others.map(courseChordName),
  }
}
