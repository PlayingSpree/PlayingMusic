import {
  ALL_PITCH_CLASSES,
  formatSpelling,
  getProgression,
  keyTonic,
  PROGRESSIONS,
  progressionInKey,
  SONGS,
  type NamedChord,
  type PitchClass,
  type Progression,
  type Song,
} from '../../theory'
import type { CourseChord } from './chords'
import type { ChordLesson, Lesson, RhythmLesson } from './lessons'
import { getRhythm, type Rhythm, type RhythmId } from './patterns'
import {
  isSolid,
  OPEN_LESSONS,
  watchedLessons,
  type CourseRecord,
} from './progress'

// What Start plays (PIANO.md §6.11): the lesson in hand, and a progression to
// play it over, made only of what the player has watched.

export interface Piece {
  id: string
  name: string
  key: string // 'C', 'Am'
  bars: readonly (readonly CourseChord[])[]
}

export interface Sitting {
  lesson: Lesson
  rhythm: RhythmId
  teach: boolean // New first, then Play
  piece: Piece
}

// Every rhythm is learned on these four, so they count as known from the first
// lesson, which comes before the chords themselves.
export const FIRST_CHORDS: readonly CourseChord[] = progressionInKey(
  getProgression('one-six-four-five'),
  0,
).flat()

// About this many bars make a whole play.
export const PLAY_BARS = 16

const nameOf = ({ root, chord, added }: CourseChord) =>
  `${root.pc}:${chord.type.id}${added ? '+' : ''}`

function chordTest(watched: readonly Lesson[]): (c: CourseChord) => boolean {
  const names = new Set(FIRST_CHORDS.map(nameOf))
  let slashes = false
  for (const lesson of watched) {
    if (lesson.kind !== 'chords') continue
    for (const chord of lesson.chords) {
      if (isSlash(chord)) slashes = true
      else names.add(nameOf(chord))
    }
  }
  return (chord) => names.has(nameOf(chord)) && (slashes || !isSlash(chord))
}

const isSlash = ({ bass, root }: NamedChord) => bass.pc !== root.pc

const FAMILY: Partial<Record<string, 'major' | 'minor'>> = {
  maj: 'major',
  maj7: 'major',
  dom7: 'major',
  maj6: 'major',
  min: 'minor',
  min7: 'minor',
  min6: 'minor',
}

// Plain progressions have no sixths or added notes, so a lesson on them puts
// its own chords in the place of the plain ones on the same roots.
function dress(
  { chords }: ChordLesson,
  chord: CourseChord,
  tonic: PitchClass,
): CourseChord {
  if (isSlash(chord)) return chord
  const options = chords.filter(
    (own) =>
      !isSlash(own) &&
      own.root.pc === chord.root.pc &&
      FAMILY[own.chord.type.id] === FAMILY[chord.chord.type.id],
  )
  // Of the two sevenths the fifth degree's is the plain one.
  const onFifth = (chord.root.pc - tonic + 12) % 12 === 7
  const wanted = options.find(
    ({ chord: { type } }) => (type.id === 'dom7') === onFifth,
  )
  const own = wanted ?? options[0]
  return own ? { ...own, root: chord.root, bass: chord.bass } : chord
}

const isSong = (source: Progression | Song): source is Song => 'meter' in source

// Whether the rhythm can carry it: a song only in its own meter, and chords that
// share a bar only on whole counts.
function carries(rhythm: Rhythm, source: Progression | Song): boolean {
  const { counts, unit } = rhythm.meter
  if (isSong(source)) {
    const { meter } = source
    if (meter.counts !== counts || meter.unit !== unit) return false
  }
  return source.bars.every(
    ({ length }) =>
      length === 1 || (rhythm.changes === 'anywhere' && counts % length === 0),
  )
}

// A plain progression goes round until it is long enough, each chord for as many
// bars as the rhythm takes.
function toLength(
  bars: readonly (readonly CourseChord[])[],
  rhythm: Rhythm,
  song: boolean,
) {
  const each = song ? 1 : rhythm.bars
  const long = bars.flatMap((bar) => Array.from({ length: each }, () => bar))
  const rounds = Math.max(1, Math.round(PLAY_BARS / long.length))
  return Array.from({ length: rounds }, () => long).flat()
}

export function piecesFor(
  rhythmId: RhythmId,
  watched: readonly Lesson[],
  focus: ChordLesson | null,
): Piece[] {
  const rhythm = getRhythm(rhythmId)
  const knows = chordTest(focus ? [...watched, focus] : watched)
  const ownNames = new Set(focus?.chords.map(nameOf))
  const slashFocus = focus?.chords.every(isSlash) === true
  const isOwn = (chord: CourseChord) =>
    slashFocus ? isSlash(chord) : ownNames.has(nameOf(chord))
  const found: { piece: Piece; own: number }[] = []
  for (const source of [...PROGRESSIONS, ...SONGS]) {
    if (!carries(rhythm, source)) continue
    for (const key of ALL_PITCH_CLASSES) {
      const plain: CourseChord[][] = progressionInKey(source, key)
      const bars =
        focus && !isSong(source)
          ? plain.map((bar) => bar.map((chord) => dress(focus, chord, key)))
          : plain
      const chords = bars.flat()
      if (!chords.every(knows)) continue
      const tonic = formatSpelling(keyTonic(key, source.mode))
      found.push({
        piece: {
          id: source.id,
          name: source.name,
          key: source.mode === 'minor' ? `${tonic}m` : tonic,
          bars: toLength(bars, rhythm, isSong(source)),
        },
        own: chords.filter(isOwn).length / chords.length,
      })
    }
  }
  if (focus === null) return found.map(({ piece }) => piece)
  // For a chord lesson, the ones that are mostly about its chords.
  const most = Math.max(0, ...found.map(({ own }) => own))
  return most === 0
    ? []
    : found.filter(({ own }) => own >= most * 0.75).map(({ piece }) => piece)
}

export type Rng = () => number

const pick = <T>(list: readonly T[], random: Rng): T | undefined =>
  list[Math.floor(random() * list.length)]

// By progression first and key after, or the ones that fit many keys would
// come up all the time.
function pickPiece(
  pieces: readonly Piece[],
  random: Rng,
  notId: string | null,
): Piece | undefined {
  const ids = [...new Set(pieces.map(({ id }) => id))]
  const others = ids.filter((id) => id !== notId)
  const id = pick(others.length > 0 ? others : ids, random)
  return pick(
    pieces.filter((piece) => piece.id === id),
    random,
  )
}

const isRhythm = (lesson: Lesson): lesson is RhythmLesson =>
  lesson.kind === 'rhythm'

// The rhythms new chords can go into, out of the lessons before theirs: solid
// ones first, then the latest.
function rhythmsForChords(record: CourseRecord, own: Lesson): RhythmId[] {
  const watched = OPEN_LESSONS.slice(0, OPEN_LESSONS.indexOf(own))
    .filter(isRhythm)
    .reverse()
  const solid = watched.filter(({ id }) => isSolid(record, id))
  const first = OPEN_LESSONS.filter(isRhythm).slice(0, 1)
  return [...solid, ...watched, ...first].map(({ rhythm }) => rhythm)
}

export interface SittingOptions {
  random: Rng
  // One lesson picked by the player, and which version of its rhythm.
  only?: { lesson: Lesson; rhythm?: RhythmId }
  // The progression played last, not to be dealt again at once.
  notId?: string | null
}

export function planSitting(
  record: CourseRecord,
  { random, only, notId = null }: SittingOptions,
): Sitting | null {
  const watched = watchedLessons(record)
  const lesson = only?.lesson ?? lessonInHand(record, watched, random)
  if (lesson === undefined || lesson.kind === 'circle') return null
  const teach = only !== undefined || record.fresh.includes(lesson.id)
  const rhythms =
    lesson.kind === 'rhythm'
      ? [only?.rhythm ?? lesson.rhythm]
      : rhythmsForChords(record, lesson)
  const focus = lesson.kind === 'chords' ? lesson : null
  for (const rhythm of rhythms) {
    const piece = pickPiece(piecesFor(rhythm, watched, focus), random, notId)
    if (piece) return { lesson, rhythm, teach, piece }
  }
  return null
}

// The first new one. With nothing new, the latest that isn't solid yet, and
// once all are, any of them.
function lessonInHand(
  record: CourseRecord,
  watched: readonly Lesson[],
  random: Rng,
): Lesson | undefined {
  return (
    watched.find(({ id }) => record.fresh.includes(id)) ??
    watched.findLast(({ id }) => !isSolid(record, id)) ??
    pick(watched, random)
  )
}
