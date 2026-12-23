import { describe, expect, it } from 'vitest'
import {
  ALL_PITCH_CLASSES,
  getProgression,
  namedChord,
  pitchClass,
  progressionInKey,
  spellingOf,
} from '../../theory'
import { SMOOTH_WANDER } from '../smooth'
import {
  ALL_TWELVE_DRILLS,
  BLUFF,
  BLUFFED_CHORDS,
  DIMINISHED_SHAPES,
  FAMILY_DRILLS,
  SEVEN_MAJORS_DRILLS,
  type CourseChord,
  type Shape,
} from './chords'
import {
  courseChordLabel,
  courseChordName,
  leftHandNote,
  rightHandNotes,
} from './hands'
import { readChord } from './judge'
import { getLesson, OPEN_LESSONS, watch, EMPTY_COURSE } from './progress'
import { newChords, sameHand } from './newChords'
import { ALL_SHAPES, inNearestShapes, inShapes } from './shapes'
import { FIRST_CHORDS, planLesson, type Piece } from './sitting'

const ROOTS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const chord = (root: string, type: 'maj' | 'min' | 'dim' = 'maj') =>
  namedChord(spellingOf(root), type)
const shaped = (plain: CourseChord, shape: Shape): CourseChord => {
  const [one] = inShapes([plain], [shape])
  if (!one) throw new Error('no chord')
  return one
}
const both = (c: CourseChord) => [leftHandNote(c), ...rightHandNotes(c)]
const middle = (notes: readonly number[] = []) =>
  notes.reduce((sum, note) => sum + note, 0) / notes.length

describe('the course’s shapes', () => {
  it.each(ROOTS)('has the root where the name says: %s', (root) => {
    for (const type of ['maj', 'min', 'dim'] as const) {
      const plain = chord(root, type)
      const place = (shape: Shape) =>
        shaped(plain, shape).hand?.findIndex(
          (note) => pitchClass(note) === plain.root.pc,
        )
      expect(place('root')).toBe(0)
      expect(place('middle')).toBe(1)
      expect(place('backwards')).toBe(2)
    }
  })

  it.each(ROOTS)('is the one that counts where it is asked for: %s', (root) => {
    const plain = chord(root)
    for (const asked of ALL_SHAPES) {
      for (const played of ALL_SHAPES) {
        const keys = both(shaped(plain, played))
        expect(readChord(keys, shaped(plain, asked))).toEqual({
          right: asked === played,
          wrong: [],
          otherShape: asked !== played,
        })
        // And without one, any of them is right.
        expect(readChord(keys, plain).right).toBe(true)
      }
    }
  })

  it('needs all of its notes, the root too, in any octave', () => {
    const f = shaped(chord('F'), 'middle') // C F A
    expect(readChord([41, 60, 65, 69], f).right).toBe(true)
    expect(readChord([29, 72, 77, 81], f).right).toBe(true)
    expect(readChord([41, 60, 69], f).right).toBe(false)
    expect(readChord([41, 60, 69], chord('F')).right).toBe(true)
  })

  it('is no other one for what the left hand adds below', () => {
    const [root, middle, backwards] = ALL_SHAPES.map((s) =>
      shaped(chord('C'), s),
    )
    if (!root || !middle || !backwards) throw new Error('no chord')
    // Octaves, or a fifth, right under the right hand.
    expect(readChord([48, 60, 64, 67, 72], backwards).right).toBe(true)
    expect(readChord([36, 48, 52, 55, 60], backwards).right).toBe(true)
    expect(readChord([48, 55, 60, 64, 67], root).right).toBe(true)
    // Or the right hand doubles its lowest note.
    expect(readChord([48, 60, 64, 67, 72], root).right).toBe(true)
    expect(readChord([48, 60, 64, 67, 72], middle)).toMatchObject({
      right: false,
      otherShape: true,
    })
    expect(readChord([36, 48, 60, 64, 67], backwards).right).toBe(false)
  })

  it('goes by its name beside the chord’s', () => {
    expect(courseChordLabel(shaped(chord('F'), 'middle'))).toBe('F (middle)')
    expect(courseChordName(shaped(chord('F'), 'middle'))).toBe('F')
    expect(courseChordLabel(chord('F'))).toBe('F')
  })
})

describe('the drills round the circle', () => {
  it.each([...FAMILY_DRILLS, ...SEVEN_MAJORS_DRILLS, ...ALL_TWELVE_DRILLS])(
    '%#: ask the course’s own shapes, on keys that are shown',
    ({ chords, shapes }) => {
      const round = inShapes(chords, shapes)
      expect(round.map(({ shape }) => shape)).toEqual(
        chords.map((_, i) => shapes[i % 2]),
      )
      for (const one of round) {
        expect(Math.min(...rightHandNotes(one))).toBeGreaterThanOrEqual(60)
        expect(Math.max(...rightHandNotes(one))).toBeLessThanOrEqual(88)
        expect(readChord(both(one), one).right).toBe(true)
      }
      round.slice(1).forEach((one, i) => {
        const before = round[i]?.hand ?? []
        one.hand?.forEach((note, voice) => {
          expect(Math.abs(note - (before[voice] ?? 0))).toBeLessThanOrEqual(4)
        })
      })
    },
  )
})

describe('the nearest shapes', () => {
  const circle = (key: number) =>
    progressionInKey(getProgression('circle-of-fifths'), pitchClass(key))

  it('stay in one place, however long it goes on', () => {
    for (const key of ALL_PITCH_CLASSES) {
      for (const first of ALL_SHAPES) {
        const bars = Array.from({ length: 6 }, () => circle(key)).flat()
        const chords = inNearestShapes(bars, first).flat()
        const home = middle(chords[0]?.hand)
        expect(chords[0]?.shape).toBe(first)
        for (const { hand } of chords) {
          expect(Math.abs(middle(hand) - home)).toBeLessThanOrEqual(
            SMOOTH_WANDER,
          )
        }
      }
    }
  })

  it('keep the notes two chords share, and the chord that stays', () => {
    const names = inNearestShapes([[...FIRST_CHORDS]], 'root')
      .flat()
      .map(courseChordLabel)
    expect(names).toEqual([
      'C (root)',
      'Am (backwards)',
      'F (middle)',
      'G (backwards)',
    ])
    const [one, two] = inNearestShapes([[chord('E♭')], [chord('E♭')]], 'root')
    expect(one).toEqual(two)
  })
})

describe('9, 11 and sus', () => {
  it('are right as the shortcut, and as the full chord, in every root', () => {
    // Not only the five that the lesson has.
    const types = ['dom9', 'dom11', 'sus2', 'sus4'] as const
    const everywhere = ROOTS.flatMap((root) =>
      types.map((type) => ({
        ...namedChord(spellingOf(root), type),
        alsoRight: BLUFF,
      })),
    )
    for (const one of [...BLUFFED_CHORDS, ...everywhere]) {
      const root = one.root.pc
      const low = 36 + root
      const shortcut = [10, 14, 17].map((n) => 48 + root + n)
      expect(readChord([low, ...shortcut], one).right).toBe(true)
      expect(rightHandNotes(one).map(pitchClass).sort()).toEqual(
        shortcut.map(pitchClass).sort(),
      )
      const full = one.chord.type.intervals.map((i) => low + 24 + i.semitones)
      expect(readChord([low, ...full], one).right).toBe(true)
      // The plain major chord is neither.
      const plain = [0, 4, 7].map((n) => low + 24 + n)
      expect(readChord([low, ...plain], one).right).toBe(false)
    }
  })

  it('are learned once for each root, with the names they share', () => {
    const lesson = getLesson('nine-eleven-sus')
    if (lesson?.kind !== 'chords') throw new Error('no lesson')
    const { chords } = newChords(lesson, FIRST_CHORDS, [])
    expect(chords.map(courseChordLabel)).toEqual([
      'C9',
      'D11',
      'Fsus2',
      'Gsus4',
      'B♭9',
    ])
    expect(chords[0] && sameHand(chords[0], lesson)).toEqual({
      sameBass: true,
      names: ['C11', 'Csus2', 'Csus4'],
    })
  })
})

it('one diminished shape is right for four chords', () => {
  const lesson = getLesson('diminished')
  if (lesson?.kind !== 'chords') throw new Error('no lesson')
  for (const group of DIMINISHED_SHAPES) {
    const [first] = group
    if (!first) throw new Error('no chord')
    for (const one of group) {
      const keys = [leftHandNote(one), ...rightHandNotes(first)]
      expect(readChord(keys, one).right).toBe(true)
      expect(sameHand(one, lesson)).toMatchObject({ sameBass: false })
      expect(sameHand(one, lesson).names).toHaveLength(3)
    }
  }
})

describe('playing them', () => {
  const dealt = (id: string, random: number): Piece => {
    const lesson = getLesson(id)
    const sitting =
      lesson &&
      planLesson(watch(EMPTY_COURSE, id), lesson, { random: () => random })
    const piece = sitting?.parts.at(-1)?.piece
    if (!piece) throw new Error(id)
    return piece
  }
  const chances = [0, 0.2, 0.4, 0.6, 0.8, 0.99]

  it('asks for shapes in these lessons and in no other', () => {
    for (const lesson of OPEN_LESSONS) {
      const asks =
        lesson.kind === 'circle' ||
        (lesson.kind === 'chords' && lesson.inversions === true)
      for (const random of chances) {
        const chords = dealt(lesson.id, random).bars.flat()
        expect(
          chords.every(({ shape }) => (shape !== undefined) === asks),
          lesson.id,
        ).toBe(true)
      }
    }
  })

  it('has several of the shortcut’s names in one progression', () => {
    for (const random of chances) {
      const types = dealt('nine-eleven-sus', random)
        .bars.flat()
        .map((c) => c.chord.type.id)
      expect(new Set(types).size).toBeGreaterThan(1)
    }
  })

  it('puts a drill’s own round into New', () => {
    const lesson = getLesson('circle-of-fifths')
    const piece = dealt('circle-of-fifths', 0)
    if (!lesson || !piece.round) throw new Error('no drill')
    const { chords, loop } = newChords(lesson, FIRST_CHORDS, piece.round)
    expect(chords).toBe(loop)
    expect(chords.map(courseChordLabel).slice(0, 3)).toEqual([
      'C (middle)',
      'F (root)',
      'B° (middle)',
    ])
  })
})
