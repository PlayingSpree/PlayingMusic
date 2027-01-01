// A run through one of Theory's topics (PIANO.md §6.12): twenty questions
// answered by tapping, with no keyboard. A store of its own beside
// practiceStore, which only counts the minutes (§7.6).

import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import { sharedAudioContext } from '../../shared/audio/context'
import { playNotes, silenceNotes } from '../../shared/audio/playNotes'
import type { PlayedNote } from '../../shared/audio/notePlayer'
import {
  getTopic,
  nextNew,
  openItems,
  pickItem,
  RUN_LENGTH,
  worstMixUp,
  type Miss,
  type MixUp,
  type QuizItem,
  type Topic,
  type TopicId,
  type TopicRecord,
} from '../practice/quiz'
import { appStorage, PersistedTheory, type TheoryRecord } from '../storage'
import { practiceStore } from './practiceStore'

const CHORD_MS = 1_400

export interface QuizSession {
  topic: Topic
  item: QuizItem
  // An answer shown before it is ever asked, a question, or how it went.
  phase: 'new' | 'asking' | 'right' | 'wrong'
  tapped: string | null
  last: string | null // the question before this one
  done: number // questions answered
  misses: readonly Miss[]
  // What was open when the run began.
  before: ReadonlySet<string>
}

export interface QuizReport {
  topic: Topic
  right: number
  total: number
  opened: readonly QuizItem[]
  mixUp: MixUp | null
}

export interface QuizStoreState {
  record: TheoryRecord
  session: QuizSession | null
  report: QuizReport | null
  start(id: TopicId): void
  // The new answer was looked at.
  gotIt(): void
  answer(label: string): void
  // On from an answered question.
  next(): void
  // To the Report, or nowhere with no question answered.
  end(): void
  dismissReport(): void
  reset(id: TopicId): void
  // Another window saved something (DESIGN.md §4).
  adoptSaved(): void
}

export interface QuizStoreDeps {
  saved?: Pick<PersistedTheory, 'show' | 'answer' | 'reset'> & {
    readonly record: TheoryRecord
  }
  random?: () => number
  play?: (notes: readonly PlayedNote[]) => void
  silence?: () => void
  // Browsers let sound start only from a tap, and Start's is the first.
  prime?: () => void
  // Each tap keeps the day's minutes running.
  active?: () => void
}

export function createQuizStore({
  saved = new PersistedTheory(appStorage),
  random = Math.random,
  play = playNotes,
  silence = silenceNotes,
  prime = () => sharedAudioContext.prime(),
  active = () => practiceStore.getState().countActivity(),
}: QuizStoreDeps = {}) {
  return createStore<QuizStoreState>()((set, get) => {
    const recordOf = ({ id }: Topic): TopicRecord => saved.record[id] ?? {}

    // What comes next: an answer that just opened, or a question.
    const deal = (
      rest: Pick<QuizSession, 'topic' | 'done' | 'misses' | 'before'>,
      last: string | null,
      card: string | null = null,
    ) => {
      const { topic } = rest
      const record = recordOf(topic)
      const fresh = nextNew(topic, record)
      const item = fresh ?? pickItem(topic, record, last, random, card)
      if (item === null) return
      set({
        session: {
          ...rest,
          item,
          phase: fresh === null ? 'asking' : 'new',
          tapped: null,
          last,
        },
      })
    }

    const conclude = () => {
      const { session } = get()
      if (session === null) return
      const { topic, done, misses, before } = session
      const open = openItems(topic, recordOf(topic))
      set({
        session: null,
        report:
          done === 0
            ? null
            : {
                topic,
                right: done - misses.length,
                total: done,
                opened: open.filter(({ id }) => !before.has(id)),
                mixUp: worstMixUp(misses),
              },
      })
    }

    return {
      record: saved.record,
      session: null,
      report: null,

      start(id) {
        prime()
        active()
        const topic = getTopic(id)
        const open = openItems(topic, recordOf(topic))
        set({ report: null })
        deal(
          {
            topic,
            done: 0,
            misses: [],
            before: new Set(open.map((item) => item.id)),
          },
          null,
        )
      },

      gotIt() {
        const { session } = get()
        if (session?.phase !== 'new') return
        active()
        saved.show(session.topic.id, session.item.id)
        set({ record: saved.record })
        deal(session, session.last, session.item.id)
      },

      answer(label) {
        const { session } = get()
        if (session?.phase !== 'asking') return
        active()
        const { topic, item, done, misses } = session
        const right = label === item.answer
        saved.answer(topic.id, item.id, right)
        play(
          item.sound.map((midi) => ({ midi, atMs: 0, durationMs: CHORD_MS })),
        )
        set({
          record: saved.record,
          session: {
            ...session,
            phase: right ? 'right' : 'wrong',
            tapped: label,
            done: done + 1,
            misses: right ? misses : [...misses, { item, tapped: label }],
          },
        })
      },

      next() {
        const { session } = get()
        if (session?.phase !== 'right' && session?.phase !== 'wrong') return
        // A right answer goes on by itself, so only the way on from a miss is
        // the player's.
        if (session.phase === 'wrong') active()
        if (session.done >= RUN_LENGTH) conclude()
        else deal(session, session.item.id)
      },

      end() {
        silence()
        conclude()
      },

      dismissReport() {
        set({ report: null })
      },

      reset(id) {
        saved.reset(id)
        set({ record: saved.record })
      },

      adoptSaved() {
        set({ record: saved.record })
        const { session } = get()
        if (session === null) return
        // Reset there, a question whose answer isn't open any more can't be
        // answered, so the run goes on from the new record.
        const { topic, item, phase, last } = session
        const record = recordOf(topic)
        const isOpen = openItems(topic, record).some(({ id }) => id === item.id)
        const wasShown = record[item.id] !== undefined
        if (phase === 'asking' && !(isOpen && wasShown)) deal(session, last)
        if (phase === 'new' && !isOpen) deal(session, last)
      },
    }
  })
}

export const quizStore = createQuizStore()

appStorage.onAdopt(() => quizStore.getState().adoptSaved())

export function useQuiz<T>(selector: (state: QuizStoreState) => T): T {
  return useStore(quizStore, selector)
}
