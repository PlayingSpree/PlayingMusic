import {
  countsPerBeat,
  getRhythm,
  type HeldBack,
  type Lesson,
  type Piece,
  type RhythmId,
  type SittingPart,
  type Slip,
} from '../practice/course'

// How Course says things (PIANO.md §6.11), on Home and on its Stage.

// The workbook's own page numbers: section, then page.
export const pageLabel = ({ section, page }: Lesson): string =>
  `p. ${section}-${page}`

export function tempoLabel(rhythm: RhythmId, beatsPerMinute: number): string {
  const note = countsPerBeat(getRhythm(rhythm).meter) === 3 ? '♩.' : '♩'
  return `${note} = ${beatsPerMinute}`
}

const AFTER: Record<number, string> = { 0: '', 0.25: 'a', 0.5: '&', 0.75: '&a' }

// The lesson, and the rhythm it is practiced in where that has another name: a
// version picked, or the one new chords go into.
export function lessonLabel({ lesson, rhythm }: SittingPart): string {
  const { name } = getRhythm(rhythm)
  return name === lesson.name ? name : `${lesson.name}, ${name}`
}

export const pieceTitle = ({ name, key }: Piece): string =>
  key === '' ? name : `${name} in ${key}`

// A count as the workbook says it: '2&' is half a count after 2.
export function countLabel(count: number): string {
  const whole = Math.floor(count)
  return `${whole + 1}${AFTER[count - whole] ?? ''}`
}

const HAND = { rh: 'right hand', lh: 'left hand' } as const

export function slipText({ kind, hand, count }: Slip): string {
  const where = countLabel(count)
  if (kind === 'wrong') return `wrong key on ${where}`
  if (kind === 'extra') return `extra note on ${where}`
  if (kind === 'shape') return `another shape on ${where}`
  const who = hand === null ? '' : `${HAND[hand]} `
  return kind === 'missed'
    ? `${who}missed ${where}`
    : `${who}${kind} on ${where}`
}

const SLIPPED: Record<Slip['kind'], string> = {
  missed: 'missed',
  shape: 'in another shape',
  wrong: 'wrong key',
  late: 'late',
  early: 'early',
  extra: 'extra note',
}

// "late 3 of 4 times"
export function heldBackText({ kind, slips, times }: HeldBack): string {
  const what = kind === null ? 'slipped' : SLIPPED[kind]
  if (times === 1) return `${what} the one time it came`
  return `${what} ${slips} of ${times} times`
}
