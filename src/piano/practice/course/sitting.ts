import {
  ALL_PITCH_CLASSES,
  formatSpelling,
  getProgression,
  keyTonic,
  PROGRESSIONS,
  progressionInKey,
  spellingOf,
  songInMeter,
  SONGS,
  tuneInKey,
  tuneNotes,
  type NamedChord,
  type OwnProgression,
  type PitchClass,
  type Progression,
  type Song,
  type TuneNote,
} from '../../theory'
import type { CourseChord } from './chords'
import { courseChordName } from './hands'
import type { ChordLesson, CircleLesson, Lesson, RhythmLesson } from './lessons'
import { getRhythm, playsChords, type Rhythm, type RhythmId } from './patterns'
import { ALL_SHAPES, inNearestShapes, inShapes } from './shapes'
import {
  isSolid,
  OPEN_LESSONS,
  watchedLessons,
  type CourseRecord,
} from './progress'
import { dueLessons } from './reviews'
import { msPerCount, startTempo } from './tempos'

// What Start plays (PIANO.md §6.11): the new lesson, the ones due for review, and
// a progression to play, made only of what the player has watched.

export interface Piece {
  id: string
  name: string
  key: string // 'C', 'Am', or empty where the name says it
  bars: readonly (readonly CourseChord[])[]
  isSong: boolean // somebody's, or the player's own
  tune?: readonly TuneNote[] // counted from the first bar
  tuneNotes: ReadonlySet<PitchClass> // what a free hand may play over it
  round?: readonly CourseChord[] // of a drill, once through
}

export interface SittingPart {
  kind: 'new' | 'review' | 'play'
  lesson: Lesson
  rhythm: RhythmId
  piece: Piece // what a new lesson leads to, too
}

export interface Sitting {
  parts: readonly SittingPart[]
  minutes: number // 0 for one lesson alone, which is as long as it takes
  newMinutes: number // the most the new lesson gets
}

// Every rhythm is learned on these four, so they count as known from the first
// lesson, which comes before the chords themselves.
export const FIRST_CHORDS: readonly CourseChord[] = progressionInKey(
  getProgression('one-six-four-five'),
  0,
).flat()

// The blues has only the three major ones.
const BLUES_CHORDS: readonly CourseChord[] = progressionInKey(
  getProgression('one-four-five'),
  0,
)
  .slice(0, 3)
  .flat()

// What a rhythm is learned on, C first.
export const chordsToLearnOn = (rhythm: RhythmId): readonly CourseChord[] =>
  getRhythm(rhythm).section === 2 ? BLUES_CHORDS : FIRST_CHORDS

// About this many bars make a whole play.
export const PLAY_BARS = 16

const nameOf = ({ root, chord, added }: CourseChord) =>
  `${root.pc}:${chord.type.id}${added ? '+' : ''}`

function chordsOf(watched: readonly Lesson[]) {
  const names = new Set(FIRST_CHORDS.map(nameOf))
  // What else is right for a chord, once that was taught.
  const alsoRight = new Map<string, CourseChord['alsoRight']>()
  let slashes = false
  for (const lesson of watched) {
    if (lesson.kind !== 'chords') continue
    for (const chord of lesson.chords) {
      if (isSlash(chord)) slashes = true
      else names.add(nameOf(chord))
      if (chord.alsoRight) alsoRight.set(nameOf(chord), chord.alsoRight)
    }
  }
  return {
    asTaught: (chord: CourseChord): CourseChord => {
      const also = alsoRight.get(nameOf(chord))
      return also ? { ...chord, alsoRight: also } : chord
    },
    slashes,
    knows: (chord: CourseChord) =>
      names.has(nameOf(chord)) && (slashes || !isSlash(chord)),
  }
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

const isAlike = (a: string, b: string) =>
  a === b || (FAMILY[a] !== undefined && FAMILY[a] === FAMILY[b])

// Those of the shortcut: where a seventh or the fifth degree stands, they all do.
const NINTHS = ['dom9', 'dom11', 'sus4', 'sus2']

// Plain progressions have no sixths or added notes, so a lesson on them puts
// its own chords in the place of the plain ones on the same roots.
function dress(
  { chords }: ChordLesson,
  chord: CourseChord,
  tonic: PitchClass,
  turn: number, // which of several
): CourseChord {
  if (isSlash(chord)) return chord
  const { type } = chord.chord
  const onFifth = (chord.root.pc - tonic + 12) % 12 === 7
  const isDominant = type.id === 'dom7' || (type.id === 'maj' && onFifth)
  const options = chords.filter(
    (own) =>
      !isSlash(own) &&
      own.root.pc === chord.root.pc &&
      (isAlike(own.chord.type.id, type.id) ||
        (isDominant && NINTHS.includes(own.chord.type.id))),
  )
  // Of the two sevenths the fifth degree's is the plain one.
  const wanted = options.filter(
    (own) => (own.chord.type.id === 'dom7') === onFifth,
  )
  const list = wanted.length > 0 ? wanted : options
  // By its root too, so that one progression has several of them.
  const own = list[(turn + chord.root.pc) % list.length]
  return own ? { ...own, root: chord.root, bass: chord.bass } : chord
}

type Source = Progression | Song | OwnProgression

const isSong = (source: Source): source is Song => 'meter' in source

// The player's own. It has the key it was written in, but no meter.
const isOwnSong = (source: Source): source is OwnProgression =>
  'key' in source && !isSong(source)

// Whether the rhythm can carry it: a song only in its own meter, and chords that
// share a bar only on whole counts.
function carries(rhythm: Rhythm, source: Source): boolean {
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

// A progression goes round until it is long enough. In a plain one each chord
// lasts for as many bars as the rhythm takes; a song, or a lesson's own piece, has
// bars of its own.
const roundsOf = (bars: number) => Math.max(1, Math.round(PLAY_BARS / bars))

function repeat<T>(list: readonly T[], times: number): T[] {
  return Array.from({ length: times }, () => list).flat()
}

function pieceOf(
  source: Source,
  key: PitchClass,
  written: readonly (readonly CourseChord[])[],
  rhythm: Rhythm,
  whole: boolean,
): Piece {
  const song = isSong(source)
  const bars = written.flatMap((bar) => repeat([bar], whole ? 1 : rhythm.bars))
  const rounds = roundsOf(bars.length)
  const tonic = formatSpelling(keyTonic(key, source.mode))
  const tune = song ? tuneInKey(source, key) : []
  // Its last note stops for the pickup of the next round.
  const nextTune =
    song && bars.length * source.meter.counts + (tune[0]?.start ?? 0)
  const lengthOf = ({ start, length }: TuneNote, round: number) =>
    nextTune && round < rounds - 1 ? Math.min(length, nextTune - start) : length
  return {
    id: source.id,
    name: source.name,
    key: source.mode === 'minor' ? `${tonic}m` : tonic,
    bars: repeat(bars, rounds),
    isSong: song || isOwnSong(source),
    tuneNotes: tuneNotes(key, source.mode),
    ...(song &&
      tune.length > 0 && {
        tune: Array.from({ length: rounds }, (_, round) =>
          tune.map((note) => ({
            ...note,
            start: note.start + round * bars.length * source.meter.counts,
            length: lengthOf(note, round),
          })),
        ).flat(),
      }),
  }
}

export function piecesFor(
  rhythmId: RhythmId,
  watched: readonly Lesson[],
  focus: ChordLesson | null,
  own: readonly OwnProgression[] = [],
  // Only this one, in these keys, however its bars are counted.
  named?: RhythmLesson['plays'],
): Piece[] {
  const rhythm = getRhythm(rhythmId)
  const { knows, slashes, asTaught } = chordsOf(
    focus ? [...watched, focus] : watched,
  )
  const focusNames = new Set(focus?.chords.map(nameOf))
  const slashFocus = focus?.chords.every(isSlash) === true
  const isFocus = (chord: CourseChord) =>
    slashFocus ? isSlash(chord) : focusNames.has(nameOf(chord))
  const found: { piece: Piece; focused: number }[] = []
  const all: Source[] = named
    ? [
        ...PROGRESSIONS,
        ...SONGS.flatMap((song) => songInMeter(song, rhythm.meter) ?? []),
      ].filter(({ id }) => id === named.id)
    : [...PROGRESSIONS, ...SONGS, ...own]
  const namedKeys = named?.keys.map((name) => spellingOf(name).pc)
  for (const [turn, source] of all.entries()) {
    if (!carries(rhythm, source)) continue
    // The player's own in its own key, or the first that has only known chords.
    const mine = isOwnSong(source)
    const keys = mine
      ? [source.key, ...ALL_PITCH_CLASSES]
      : (namedKeys ?? ALL_PITCH_CLASSES)
    for (const key of keys) {
      const plain = !mine && !isSong(source)
      const bars = progressionInKey(source, key).map((bar) =>
        bar.map((chord): CourseChord => {
          if (focus && plain) return dress(focus, chord, key, turn)
          // Until slash chords are watched, one is played over its root.
          return mine && !slashes ? { ...chord, bass: chord.root } : chord
        }),
      )
      const chords = bars.flat()
      if (!chords.every(knows)) continue
      found.push({
        piece: pieceOf(
          source,
          key,
          bars.map((bar) => bar.map(asTaught)),
          rhythm,
          !plain || named !== undefined,
        ),
        focused: chords.filter(isFocus).length / chords.length,
      })
      if (mine) break
    }
  }
  if (focus === null) return found.map(({ piece }) => piece)
  // For a chord lesson, the ones that are mostly about its chords.
  const most = Math.max(0, ...found.map(({ focused }) => focused))
  return most === 0
    ? []
    : found
        .filter(({ focused }) => focused >= most * 0.75)
        .map(({ piece }) => piece)
}

// The drills round the circle of fifths, each a piece of its own.
export function drillsOf(lesson: CircleLesson, rhythmId: RhythmId): Piece[] {
  const rhythm = getRhythm(rhythmId)
  return lesson.drills.map(({ chords, shapes }, i) => {
    const round = inShapes(chords, shapes)
    const bars = round.flatMap((chord) => repeat([[chord]], rhythm.bars))
    const [first] = chords
    const from = first ? courseChordName(first) : ''
    return {
      id: `${lesson.id}-${i + 1}`,
      name: `Circle from ${from}, ${shapes.join(' and ')}`,
      key: '',
      bars: repeat(bars, roundsOf(bars.length)),
      isSong: false,
      // No key, and no free hand: the rhythms it goes into play chords.
      tuneNotes: new Set(),
      round,
    }
  })
}

const isTriad = ({ chord, root, bass, added }: CourseChord) =>
  chord.type.intervals.length === 3 && root.pc === bass.pc && !added

export type Rng = () => number

const pick = <T>(list: readonly T[], random: Rng): T | undefined =>
  list[Math.floor(random() * list.length)]

// By progression first and key after, or the ones that fit many keys would
// come up all the time.
function pickPiece(
  pieces: readonly Piece[],
  random: Rng,
  not: ReadonlySet<string | undefined>,
): Piece | undefined {
  const ids = [...new Set(pieces.map(({ id }) => id))]
  const others = ids.filter((id) => !not.has(id))
  const id = pick(others.length > 0 ? others : ids, random)
  return pick(
    pieces.filter((piece) => piece.id === id),
    random,
  )
}

const isRhythm = (lesson: Lesson): lesson is RhythmLesson =>
  lesson.kind === 'rhythm'

// What a lesson can be played on: the course's own piece or drills, where the
// version can carry them, or else anything it can.
export function piecesOf(
  lesson: Lesson,
  rhythm: RhythmId,
  watched: readonly Lesson[],
  own: readonly OwnProgression[] = [],
): Piece[] {
  if (lesson.kind === 'circle') return drillsOf(lesson, rhythm)
  const plays = isRhythm(lesson) ? lesson.plays : undefined
  const named = plays ? piecesFor(rhythm, watched, null, [], plays) : []
  if (named.length > 0) return named
  const focus = lesson.kind === 'chords' ? lesson : null
  const pieces = piecesFor(rhythm, watched, focus, own)
  // Only triads have the three shapes.
  return focus?.inversions
    ? pieces.filter(({ bars }) => bars.flat().every(isTriad))
    : pieces
}

// The rhythms chords can go into, out of the lessons before theirs: solid ones
// first, then the latest. Not those of single notes, nor the blues.
function rhythmsForChords(record: CourseRecord, own: Lesson): RhythmId[] {
  const watched = OPEN_LESSONS.slice(0, OPEN_LESSONS.indexOf(own))
    .filter(isRhythm)
    .filter(({ section, rhythm }) => {
      return section === 1 && playsChords(getRhythm(rhythm))
    })
    .reverse()
  const solid = watched.filter(({ id }) => isSolid(record, id))
  const first = OPEN_LESSONS.filter(isRhythm).slice(0, 1)
  return [...solid, ...watched, ...first].map(({ rhythm }) => rhythm)
}

export interface SittingOptions {
  random: Rng
  today: string
  minutes: number // the daily goal, or the routine's for it
  // Progressions the player wrote.
  own?: readonly OwnProgression[]
}

// A lesson and something to play it on: not what it was played on last, nor what
// this sitting has already. Play takes a song every other time, where one fits:
// there are far fewer of them.
function deal(
  record: CourseRecord,
  kind: SittingPart['kind'],
  lesson: Lesson,
  { random, own }: Pick<SittingOptions, 'random' | 'own'>,
  { version, not = [] }: { version?: RhythmId; not?: readonly string[] } = {},
): SittingPart | null {
  const watched = watchedLessons(record)
  const rhythms =
    lesson.kind === 'rhythm'
      ? [version ?? lesson.rhythm]
      : rhythmsForChords(record, lesson)
  const taken = new Set([...not, record.reviews[lesson.id]?.piece])
  for (const rhythm of rhythms) {
    const all = piecesOf(lesson, rhythm, watched, own)
    const songs = all.filter(({ id, isSong }) => isSong && !taken.has(id))
    const aSong = kind === 'play' && songs.length > 0 && random() < 0.5
    const piece = pickPiece(aSong ? songs : all, random, taken)
    if (piece && lesson.kind === 'chords' && lesson.inversions) {
      const shape = pick(ALL_SHAPES, random) ?? 'root'
      const bars = inNearestShapes(piece.bars, shape)
      return { kind, lesson, rhythm, piece: { ...piece, bars } }
    }
    if (piece) return { kind, lesson, rhythm, piece }
  }
  return null
}

const tempoIn = ({ tempos }: CourseRecord, rhythm: RhythmId) =>
  tempos[rhythm] ?? startTempo(rhythm)

// How long the whole of it takes, with the bar that counts in.
export function minutesOf(
  record: CourseRecord,
  { rhythm, piece }: SittingPart,
): number {
  const { meter } = getRhythm(rhythm)
  const countMs = msPerCount(meter, tempoIn(record, rhythm))
  return ((piece.bars.length + 1) * meter.counts * countMs) / 60_000
}

// A new lesson gets half of the sitting, but no less than this.
export const LEAST_NEW_MINUTES = 2
// Play is played again after the change that held it back.
const PLAY_ROUNDS = 2

export function planSitting(
  record: CourseRecord,
  options: SittingOptions,
): Sitting | null {
  const { random, today, minutes } = options
  const lesson = lessonInHand(record, random)
  if (lesson === undefined) return null
  const play = deal(record, 'play', lesson, options)
  if (play === null) return null
  const isNew = record.fresh.includes(lesson.id)
  const newMinutes = Math.max(LEAST_NEW_MINUTES, minutes / 2)
  const reviews: SittingPart[] = []
  let left =
    minutes - (isNew ? newMinutes : 0) - PLAY_ROUNDS * minutesOf(record, play)
  for (const due of dueLessons(record, today)) {
    if (due.id === lesson.id) continue
    const not = [play, ...reviews].map(({ piece }) => piece.id)
    const review = deal(record, 'review', due, options, { not })
    if (review === null) continue
    left -= minutesOf(record, review)
    // Always one, or a short goal would never get to any.
    if (left < 0 && reviews.length > 0) break
    reviews.push(review)
  }
  return {
    parts: [
      ...(isNew ? [{ ...play, kind: 'new' as const }] : []),
      ...reviews,
      play,
    ],
    minutes,
    newMinutes,
  }
}

// One lesson picked by the player, and which version of its rhythm.
export function planLesson(
  record: CourseRecord,
  lesson: Lesson,
  options: Pick<SittingOptions, 'random' | 'own'>,
  version?: RhythmId,
): Sitting | null {
  const play = deal(record, 'play', lesson, options, {
    ...(version && { version }),
  })
  return (
    play && {
      parts: [{ ...play, kind: 'new' }, play],
      minutes: 0,
      newMinutes: Infinity,
    }
  )
}

// Another one to play, while there is time: any lesson but the last one's.
export function anotherPlay(
  record: CourseRecord,
  played: readonly SittingPart[],
  options: Pick<SittingOptions, 'random' | 'own'>,
): SittingPart | null {
  const learnt = watchedLessons(record).filter(
    ({ id }) => !record.fresh.includes(id),
  )
  const others = learnt.filter(({ id }) => id !== played.at(-1)?.lesson.id)
  const lesson = pick(others.length > 0 ? others : learnt, options.random)
  const not = played.map(({ piece }) => piece.id)
  return lesson ? deal(record, 'play', lesson, options, { not }) : null
}

// The first new one. With nothing new, the latest that isn't solid yet, and
// once all are, any of them.
function lessonInHand(record: CourseRecord, random: Rng): Lesson | undefined {
  const watched = watchedLessons(record)
  return (
    watched.find(({ id }) => record.fresh.includes(id)) ??
    watched.findLast(({ id }) => !isSolid(record, id)) ??
    pick(watched, random)
  )
}
