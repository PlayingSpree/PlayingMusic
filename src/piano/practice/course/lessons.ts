import {
  ADD_TWOS,
  ALL_TWELVE_DRILLS,
  B_CHORDS,
  BLUFFED_CHORDS,
  C_FAMILY,
  CLUSTER_CHORDS,
  DIMINISHED_SHAPES,
  F_SHARP_CHORDS,
  FAMILY_DRILLS,
  FOUR_MORE_MAJORS,
  LAST_MINORS,
  SEVEN_MAJORS_DRILLS,
  SEVENTHS,
  SIX_NEW_CHORDS,
  SIXTHS,
  SLASH_CHORDS,
  type CircleDrill,
  type CourseChord,
} from './chords'
import { RHYTHMS, type RhythmId } from './patterns'

// The course's lessons in its own order, each at its workbook page. Pages with
// only text on them have no lesson.

interface LessonPlace {
  // Saved with the player's progress: never rename one.
  id: string
  name: string
  section: number
  page: number
}

export interface RhythmLesson extends LessonPlace {
  kind: 'rhythm'
  rhythm: RhythmId
  versions: readonly RhythmId[] // the others, picked on the lesson
  // What the page plays it over, a progression's or a song's id, and in which
  // keys. Absent means anything whose chords are known.
  plays?: { id: string; keys: readonly string[] }
}

export interface ChordLesson extends LessonPlace {
  kind: 'chords'
  chords: readonly CourseChord[]
  // Each chord in its three shapes, and the shape asked for is the one that counts.
  inversions?: true
}

export interface CircleLesson extends LessonPlace {
  kind: 'circle'
  drills: readonly CircleDrill[]
}

export type Lesson = RhythmLesson | ChordLesson | CircleLesson

const rhythm = (
  id: RhythmId,
  versions: readonly RhythmId[] = [],
  plays?: RhythmLesson['plays'],
): RhythmLesson => {
  const { name, section, page } = RHYTHMS[id]
  return {
    kind: 'rhythm',
    id,
    name,
    section,
    page,
    rhythm: id,
    versions,
    ...(plays && { plays }),
  }
}

const chordLesson = (
  id: string,
  name: string,
  section: number,
  page: number,
  chords: readonly CourseChord[],
): ChordLesson => ({ kind: 'chords', id, name, section, page, chords })

const BLUES = { id: 'twelve-bar-blues', keys: ['C', 'G'] }

export const LESSONS: readonly Lesson[] = [
  rhythm('left-note-right-chord'),
  chordLesson('c-family', 'C family chords', 1, 43, C_FAMILY),
  rhythm('straight-beat', ['straight-beat-held', 'straight-beat-eighths']),
  rhythm('broken-chord-ballad', [], { id: 'circle-of-fifths', keys: ['C'] }),
  rhythm('half-beat-bounce'),
  rhythm('1-5-123'),
  rhythm('oom-pah', ['oom-pah-2']),
  rhythm('1-5-123-5-1'),
  chordLesson('d-e-a-b-flat', 'D, E, A and B♭', 1, 119, FOUR_MORE_MAJORS),
  rhythm('1-5-1-3-5'),
  rhythm('oom-pah-pah'),
  rhythm('six-eight-split', ['six-eight-split-light']),
  chordLesson('sevenths', 'Seventh chords', 1, 177, SEVENTHS),
  chordLesson('sixths', 'Sixth chords', 1, 199, SIXTHS),
  rhythm('split-chord', [
    'left-note-split-chord',
    'left-note-split-chord-slow',
  ]),
  {
    ...rhythm(
      'broken-chord-two-octaves',
      [
        'broken-chord-four-octaves',
        '1-5-123-six-eight',
        '1-5-123-5-1',
        'left-hand-split',
        'left-hand-1-5-123',
        'left-hand-split-held',
      ],
      { id: 'greensleeves', keys: ['A'] },
    ),
    id: 'greensleeves',
    name: 'Greensleeves',
    page: 217,
  },
  rhythm('country-shuffle', ['country-straight', 'country-three-four']),
  chordLesson('add-two', 'add2 chords', 1, 241, ADD_TWOS),
  rhythm('twist'),
  chordLesson(
    'slash-chords',
    'Slash chords and bass runs',
    1,
    252,
    SLASH_CHORDS,
  ),
  rhythm('static-broken-chord', ['static-broken-chord-1-5-1']),
  rhythm('improvising-1-5-123'),
  rhythm('three-beat-bounce', [
    'three-beat-bounce-light',
    'three-beat-bounce-slow',
  ]),
  rhythm('1-5-123-three-four', [], { id: 'silent-night', keys: ['C'] }),
  rhythm('bossa-nova-bounce'),
  rhythm('twist-2'),
  rhythm('reggae', ['reggae-half', 'reggae-double', 'reggae-double-half']),
  rhythm('more-six-eight', [
    'more-six-eight-2',
    'more-six-eight-3',
    'more-six-eight-4',
    'more-six-eight-5',
  ]),

  rhythm('triad-blues', [], BLUES),
  rhythm('triad-blues-alternate', [], BLUES),
  rhythm('straight-eight-boogie', ['straight-eight-boogie-eighths'], BLUES),
  rhythm('extended-boogie', ['extended-boogie-eighths'], BLUES),
  rhythm('blueberry-hill', [], BLUES),
  rhythm('boogie-shuffle', [], BLUES),
  rhythm('blues-brothers', [], { ...BLUES, keys: ['G'] }),

  {
    ...chordLesson('inversions', 'Inversions', 3, 3, [
      ...C_FAMILY,
      ...FOUR_MORE_MAJORS,
    ]),
    inversions: true,
  },
  {
    kind: 'circle',
    id: 'circle-of-fifths',
    name: 'Circle of fifths',
    section: 3,
    page: 157,
    drills: [...FAMILY_DRILLS, ...SEVEN_MAJORS_DRILLS],
  },

  chordLesson('b-chords', 'B♭m, B and Bm', 4, 8, B_CHORDS),
  chordLesson(
    'six-new-chords',
    'Cm, Fm, Gm, D♭, E♭ and A♭',
    4,
    44,
    SIX_NEW_CHORDS,
  ),
  chordLesson('f-sharp-chords', 'F♯ and F♯m', 4, 116, F_SHARP_CHORDS),
  chordLesson('last-minors', 'C♯m, D♯m and G♯m', 4, 136, LAST_MINORS),
  {
    kind: 'circle',
    id: 'circle-of-fifths-all',
    name: 'Circle of fifths, all twelve',
    section: 4,
    page: 150,
    drills: ALL_TWELVE_DRILLS,
  },

  chordLesson('nine-eleven-sus', '9, 11 and sus', 5, 3, BLUFFED_CHORDS),
  chordLesson(
    'diminished',
    'Diminished chords',
    5,
    14,
    DIMINISHED_SHAPES.flat(),
  ),
  chordLesson('clusters', 'Clusters', 5, 23, CLUSTER_CHORDS),
]
