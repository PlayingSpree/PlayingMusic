// What Theory asks and how its answers open (PIANO.md §6.12), whatever the
// topic: a run deals questions among the open answers, three right in a row
// passes one, and each pass opens the next. Pure TS.

import type { ComboGrade } from '../stats'

export const RUN_LENGTH = 20
// How many answers not yet passed are open at once.
export const LEARNING = 3
export const PASS_ROW = 3
// An answer's last results, and how many of them make a grade.
export const RECENT_ANSWERS = 10
export const MIN_GRADED = 5

export interface QuizItem {
  // Saved by it, so it is never renamed.
  id: string
  ask: string
  // The pad's label that is right.
  answer: string
  name: string
  // Its name where there is little room.
  short: string
  // How to work it out.
  rule: string
  // What sounds after an answer.
  sound: readonly number[]
  // What the question shows: a key signature, by its sharps (flats below 0).
  fifths: number
}

export type TopicId = 'keys'

export interface Topic {
  id: TopicId
  name: string
  // The pad, row by row, the same for every question; null is a gap.
  pad: readonly (string | null)[]
  columns: number
  // In the order they open.
  items: readonly QuizItem[]
}

// How one answer has gone, there once it has been shown.
export interface AnswerRecord {
  recent: readonly boolean[] // right or not, oldest first
  passed: boolean
}

export type TopicRecord = Readonly<Record<string, AnswerRecord>>

export const SHOWN: AnswerRecord = { recent: [], passed: false }

// Every passed answer and the next few to learn, in the topic's order.
export function openItems(topic: Topic, record: TopicRecord): QuizItem[] {
  let learning = 0
  return topic.items.filter(
    ({ id }) => record[id]?.passed === true || learning++ < LEARNING,
  )
}

// The labels that can be tapped: every open answer's, whatever is asked. Lit
// for the question alone, a few open minor keys would give the answer away.
export function openLabels(topic: Topic, record: TopicRecord): Set<string> {
  return new Set(openItems(topic, record).map(({ answer }) => answer))
}

// An answer that is open and was never shown.
export function nextNew(topic: Topic, record: TopicRecord): QuizItem | null {
  return (
    openItems(topic, record).find(({ id }) => record[id] === undefined) ?? null
  )
}

// A pass is kept: a slip later shows in the grade alone.
export function withAnswer(
  { recent, passed }: AnswerRecord,
  right: boolean,
): AnswerRecord {
  const now = [...recent, right].slice(-RECENT_ANSWERS)
  const row = now.slice(-PASS_ROW)
  return {
    recent: now,
    passed: passed || (row.length === PASS_ROW && row.every(Boolean)),
  }
}

const LEARNING_WEIGHT = 7
const SLIP_WEIGHT = 2
const SLIPS_COUNTED = 5

// What is still being learned comes up most, then what went wrong lately.
export function itemWeight({ recent, passed }: AnswerRecord): number {
  if (!passed) return LEARNING_WEIGHT
  const slips = recent.slice(-SLIPS_COUNTED).filter((right) => !right).length
  return 1 + SLIP_WEIGHT * slips
}

// The next question, never the same twice running, nor the one on the `card` just
// looked at if there is another. Null before anything was shown.
export function pickItem(
  topic: Topic,
  record: TopicRecord,
  last: string | null,
  random: () => number,
  card: string | null = null,
): QuizItem | null {
  const shown = openItems(topic, record).flatMap((item) => {
    const answers = record[item.id]
    return answers === undefined ? [] : [{ item, weight: itemWeight(answers) }]
  })
  const others = shown.filter(({ item }) => item.id !== last)
  const fresh = others.filter(({ item }) => item.id !== card)
  const pool = [fresh, others, shown].find(({ length }) => length > 0) ?? []
  let at = random() * pool.reduce((sum, { weight }) => sum + weight, 0)
  for (const { item, weight } of pool) {
    at -= weight
    if (at < 0) return item
  }
  return pool.at(-1)?.item ?? null
}

const GRADES: readonly (readonly [number, ComboGrade])[] = [
  [1, 'S'],
  [0.9, 'A'],
  [0.8, 'B'],
  [0.7, 'C'],
  [0.6, 'D'],
]

// An average of shares can come out a hair under the one they all have.
const ROUNDING = 1e-9

const gradeOfShare = (share: number): ComboGrade =>
  GRADES.find(([from]) => share >= from - ROUNDING)?.[1] ?? 'F'

const shareRight = (recent: readonly boolean[]) =>
  recent.filter(Boolean).length / recent.length

// How often it was right, and never how fast. Null until there is enough to
// go by.
export function answerGrade(
  answers: AnswerRecord | undefined,
): ComboGrade | null {
  if (answers === undefined || answers.recent.length < MIN_GRADED) return null
  return gradeOfShare(shareRight(answers.recent))
}

// The average over the open answers that have a grade.
export function topicGrade(
  topic: Topic,
  record: TopicRecord,
): ComboGrade | null {
  const shares = openItems(topic, record).flatMap(({ id }) => {
    const recent = record[id]?.recent ?? []
    return recent.length < MIN_GRADED ? [] : [shareRight(recent)]
  })
  if (shares.length === 0) return null
  return gradeOfShare(shares.reduce((a, b) => a + b, 0) / shares.length)
}

export interface Miss {
  item: QuizItem
  tapped: string
}

export interface MixUp extends Miss {
  times: number
}

// The two answers a run took for each other most, either way round, by the
// question that went wrong last.
export function worstMixUp(misses: readonly Miss[]): MixUp | null {
  const pairs = new Map<string, MixUp>()
  for (const { item, tapped } of misses) {
    const key = [item.ask, ...[item.answer, tapped].sort()].join(' ')
    const times = (pairs.get(key)?.times ?? 0) + 1
    pairs.set(key, { item, tapped, times })
  }
  return [...pairs.values()].reduce<MixUp | null>(
    (worst, pair) =>
      worst === null || pair.times > worst.times ? pair : worst,
    null,
  )
}
