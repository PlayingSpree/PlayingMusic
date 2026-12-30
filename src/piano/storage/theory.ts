// Theory's saved record (PIANO.md §6.12, §8): per topic, how each answer shown
// so far has gone. What is open and every grade follow from it.

import {
  RECENT_ANSWERS,
  SHOWN,
  TOPICS,
  withAnswer,
  type AnswerRecord,
  type TopicId,
  type TopicRecord,
} from '../practice/quiz'
import type { AppStorage } from './appStorage'

export type TheoryRecord = Readonly<Partial<Record<TopicId, TopicRecord>>>

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function sanitizeAnswer(value: unknown): AnswerRecord | null {
  const { recent, passed } = asRecord(value)
  if (!Array.isArray(recent)) return null
  if (!recent.every((right) => typeof right === 'boolean')) return null
  return { recent: recent.slice(-RECENT_ANSWERS), passed: passed === true }
}

// An answer or a topic it doesn't know is dropped, and the rest is kept.
export function sanitizeTheory(value: unknown): TheoryRecord {
  const raw = asRecord(value)
  const theory: Partial<Record<TopicId, TopicRecord>> = {}
  for (const { id, items } of TOPICS) {
    const saved = asRecord(raw[id])
    const record: Record<string, AnswerRecord> = {}
    for (const item of items) {
      const answers = sanitizeAnswer(saved[item.id])
      if (answers !== null) record[item.id] = answers
    }
    if (Object.keys(record).length > 0) theory[id] = record
  }
  return theory
}

// Where the quiz store keeps its record.
export class PersistedTheory {
  private readonly storage: AppStorage

  constructor(storage: AppStorage) {
    this.storage = storage
  }

  get record(): TheoryRecord {
    return this.storage.state.theory
  }

  // Shown, so that it can be asked from now on.
  show(topic: TopicId, item: string): void {
    this.change(topic, item, (answers) => answers)
  }

  answer(topic: TopicId, item: string, right: boolean): void {
    this.change(topic, item, (answers) => withAnswer(answers, right))
  }

  reset(topic: TopicId): void {
    this.storage.update((state) => {
      const theory = { ...state.theory }
      delete theory[topic]
      return { ...state, theory }
    })
  }

  private change(
    topic: TopicId,
    item: string,
    to: (answers: AnswerRecord) => AnswerRecord,
  ): void {
    this.storage.update((state) => {
      const record = state.theory[topic] ?? {}
      const answers = to(record[item] ?? SHOWN)
      return {
        ...state,
        theory: { ...state.theory, [topic]: { ...record, [item]: answers } },
      }
    })
  }
}
