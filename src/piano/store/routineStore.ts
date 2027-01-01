// A session of the practice routine (PIANO.md §6.13): which thing is on, how long
// it has been played, and going from one to the next. Each thing is played by its
// own mode's store, which this only opens, ends and closes. Nothing here ends
// anything by itself.

import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import {
  planRoutine,
  type RoutineFacts,
  type RoutineGoal,
  type RoutineRecord,
  type SessionSize,
  type Thing,
} from '../practice/routine'
import { appStorage, localDateKey, PersistedRoutine } from '../storage'
import { courseStore } from './courseStore'
import { piecesStore } from './piecesStore'
import { practiceStore } from './practiceStore'
import { readingStore } from './readingStore'

export type RoutinePhase =
  | 'waiting' // for a key, before a thing that would begin by itself
  | 'playing'
  | 'result' // ended, with its usual end on the screen
  | 'finished' // the session is over: the last result, if any, and the total

export interface RoutineSession {
  size: SessionSize
  things: readonly Thing[]
  index: number
  phase: RoutinePhase
  // There is no result to show, so the total stands alone.
  bare: boolean
  playedMs: readonly number[] // of each thing, active time
}

export interface RoutineStoreState {
  record: RoutineRecord
  session: RoutineSession | null
  setGoal(goal: RoutineGoal): void
  fold(folded: boolean): void
  // False without a goal to build it on.
  start(size: SessionSize): boolean
  // The bar's button: ends the thing and shows what came of it, or goes on from
  // there. With nothing to show it goes straight on.
  next(): void
  // Ends the session from any of its things, over the result of the one on.
  finish(): void
  // The mode's own End: the same result, but with none the session is left.
  end(): void
  // The same thing once more, from its result.
  again(): void
  leave(): void
  // Starts a thing that waits, from the screen or by a key.
  begin(): void
  onHeldChange(held: ReadonlySet<number>): void
  // So much active time went by.
  played(ms: number): void
  // A mode may have left its result by itself, as a key on the bar map does.
  settle(): void
  adoptSaved(): void
}

// How a thing is played by its mode.
export interface Player {
  // False where it isn't there to play any more: another window removed it.
  isThere?(): boolean
  // Ready for the first key, or running where that is how it begins.
  open(): void
  // Stops it. Whether its usual end is now on the screen.
  finish(): boolean
  // Whether that is on the screen already, however it got there.
  isOver(): boolean
  // Leaves nothing of it behind.
  close(): void
}

export function playerOf(thing: Thing): Player {
  switch (thing.kind) {
    case 'easy': {
      const { easy } = thing
      if (easy === 'reading') {
        const isOver = () => readingStore.getState().report !== null
        return {
          open: () => readingStore.getState().start({ inRoutine: true }),
          finish: () => {
            if (!isOver()) readingStore.getState().end()
            return isOver()
          },
          isOver,
          close: () => {
            readingStore.getState().end()
            readingStore.getState().dismissReport()
          },
        }
      }
      const isOver = () => practiceStore.getState().report !== null
      return {
        open: () => practiceStore.getState().prepareEasyStart(easy),
        finish: () => {
          practiceStore.getState().endSession()
          return isOver()
        },
        isOver,
        close: () => practiceStore.getState().returnFromEasyStart(),
      }
    }
    case 'course':
      return {
        open: () => courseStore.getState().start(thing.minutes),
        finish: () => courseStore.getState().finish(),
        isOver: () => courseStore.getState().session?.phase === 'done',
        close: () => courseStore.getState().end(),
      }
    case 'piece': {
      const isOver = () => piecesStore.getState().open?.map != null
      return {
        isThere: () =>
          piecesStore.getState().pieces.some(({ id }) => id === thing.id),
        open: () =>
          void piecesStore.getState().openPiece(thing.id, { worstFirst: true }),
        finish: () => isOver() || piecesStore.getState().end(),
        isOver,
        close: () => piecesStore.getState().close(),
      }
    }
    case 'pick':
      return {
        open: () => {},
        finish: () => false,
        isOver: () => false,
        close: () => {},
      }
  }
}

export function routineFacts(): RoutineFacts {
  const { passedCounts, songsByEar } = practiceStore.getState()
  return {
    today: localDateKey(new Date()),
    passed: passedCounts(),
    readingLevel: readingStore.getState().level,
    songStep: songsByEar.step,
    course: courseStore.getState().record,
    pieces: piecesStore.getState().pieces,
  }
}

export interface RoutineStoreDeps {
  saved?: Pick<PersistedRoutine, 'record' | 'setGoal' | 'fold' | 'tookTurn'>
  facts?: () => RoutineFacts
  player?: (thing: Thing) => Player
  // Saves the minutes still buffered, so what shows them has them all.
  saveMinutes?: () => void
}

export function createRoutineStore({
  saved = new PersistedRoutine(appStorage),
  facts = routineFacts,
  player = playerOf,
  saveMinutes = () => practiceStore.getState().refreshGoal(),
}: RoutineStoreDeps = {}) {
  let held: ReadonlySet<number> = new Set()
  let handsUp = false // since a thing began to wait

  return createStore<RoutineStoreState>()((set, get) => {
    const patch = (fields: Partial<RoutineSession>) => {
      const { session } = get()
      if (session !== null) set({ session: { ...session, ...fields } })
    }

    const thingOf = ({ things, index }: RoutineSession): Thing => {
      const thing = things[index]
      if (thing === undefined) throw new Error('No such thing')
      return thing
    }

    const isLast = ({ things, index }: RoutineSession) =>
      index === things.length - 1

    // Once it was played or passed over, the next session has another one. An
    // easy start opened and left without a key is still to come.
    const takeTurn = (session: RoutineSession) => {
      const thing = thingOf(session)
      if (thing.kind !== 'easy') return
      if (saved.record.lastEasy === thing.easy) return
      saved.tookTurn(thing.easy)
      set({ record: saved.record })
    }

    // On to the thing after this one, or to the total.
    const passOver = (session: RoutineSession) => {
      if (isLast(session)) set({ session: { ...session, ...TOTAL } })
      else goTo(session, session.index + 1)
    }

    const goTo = (session: RoutineSession, index: number) => {
      const next = { ...session, index, phase: 'playing' as const }
      const thing = thingOf(next)
      if (player(thing).isThere?.() === false) {
        passOver(next)
        return
      }
      // Course's music would start under hands that are still on the phone.
      if (thing.kind === 'course' && index > 0) {
        handsUp = held.size === 0
        set({ session: { ...next, phase: 'waiting' } })
        return
      }
      player(thing).open()
      set({ session: next })
    }

    const close = (session: RoutineSession) => {
      if (session.phase !== 'waiting') player(thingOf(session)).close()
    }

    const goOn = (session: RoutineSession) => {
      close(session)
      passOver(session)
    }

    const leave = () => {
      const { session } = get()
      if (session === null) return
      // Of two things only the one on is open.
      if (session.phase !== 'waiting' && !session.bare) {
        player(thingOf(session)).close()
      }
      saveMinutes()
      set({ session: null })
    }

    return {
      record: saved.record,
      session: null,

      setGoal(goal) {
        saved.setGoal(goal)
        set({ record: saved.record })
      },

      fold(folded) {
        saved.fold(folded)
        set({ record: saved.record })
      },

      start(size) {
        leave()
        const things = planRoutine(size, saved.record, facts())
        if (things === null) return false
        const playedMs = things.map(() => 0)
        goTo(
          { size, things, index: 0, phase: 'playing', bare: false, playedMs },
          0,
        )
        return true
      },

      next() {
        const { session } = get()
        if (session === null) return
        if (session.phase === 'finished') {
          leave()
          return
        }
        if (isLast(session)) {
          get().finish()
          return
        }
        takeTurn(session)
        if (session.phase === 'waiting') {
          goOn(session)
          return
        }
        const { finish, isOver } = player(thingOf(session))
        if (isOver()) {
          goOn(session)
          return
        }
        const shows = finish()
        saveMinutes()
        if (shows) patch({ phase: 'result' })
        else goOn(session)
      },

      finish() {
        const { session } = get()
        if (session === null || session.phase === 'finished') return
        takeTurn(session)
        const shows =
          session.phase !== 'waiting' && player(thingOf(session)).finish()
        saveMinutes()
        if (shows) {
          patch({ phase: 'finished' })
          return
        }
        close(session)
        set({ session: { ...session, ...TOTAL } })
      },

      end() {
        const { session } = get()
        if (session === null) return
        if (session.phase === 'waiting' || !player(thingOf(session)).finish()) {
          leave()
          return
        }
        saveMinutes()
        patch({ phase: 'result' })
      },

      again() {
        const { session } = get()
        if (session === null || session.phase === 'waiting') return
        if (player(thingOf(session)).isThere?.() === false) return
        player(thingOf(session)).open()
        patch({ phase: 'playing' })
      },

      leave,

      begin() {
        const { session } = get()
        if (session?.phase !== 'waiting') return
        player(thingOf(session)).open()
        patch({ phase: 'playing' })
      },

      onHeldChange(next) {
        const pressed = [...next].some((note) => !held.has(note))
        held = next
        if (get().session?.phase !== 'waiting') return
        if (next.size === 0) handsUp = true
        else if (pressed && handsUp) get().begin()
      },

      played(ms) {
        const { session } = get()
        if (session?.phase !== 'playing') return
        takeTurn(session)
        const { index, playedMs } = session
        patch({
          playedMs: playedMs.map((was, i) => (i === index ? was + ms : was)),
        })
      },

      settle() {
        const { session } = get()
        if (session === null || session.bare) return
        if (session.phase !== 'result' && session.phase !== 'finished') return
        if (!player(thingOf(session)).isOver()) patch({ phase: 'playing' })
      },

      adoptSaved() {
        set({ record: saved.record })
      },
    }
  })
}

const TOTAL = { phase: 'finished', bare: true } as const

export const routineStore = createRoutineStore()

appStorage.onAdopt(() => routineStore.getState().adoptSaved())

practiceStore.subscribe(({ activeMs }, prev) => {
  const ms = activeMs - prev.activeMs
  if (ms > 0) routineStore.getState().played(ms)
})
piecesStore.subscribe(({ open }, prev) => {
  if (open !== null && open.map === null && prev.open?.map != null) {
    routineStore.getState().settle()
  }
})
courseStore.subscribe(({ session }, prev) => {
  if (
    session !== null &&
    session.phase !== 'done' &&
    prev.session?.phase === 'done'
  ) {
    routineStore.getState().settle()
  }
})

export function useRoutine<T>(selector: (state: RoutineStoreState) => T): T {
  return useStore(routineStore, selector)
}
