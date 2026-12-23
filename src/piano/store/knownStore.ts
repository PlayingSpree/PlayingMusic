// Show what I know (PIANO.md §5.5): asks the active preset's chords one after
// another and passes the ones played right in time. A store of its own beside
// practiceStore, which keeps the pool and saves its progress: nothing here is a
// rep, so no stats, grade or session is touched. Practice minutes stay there
// too, since they count any playing (§7.6).

import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import {
  comboKey,
  KnownFinder,
  knownWithinMs,
  PromptJudge,
  SHOW_ROUND_MS,
  type Combo,
  type LifecycleState,
  type Pool,
  type PracticeSettings,
  type PresetProgressRecord,
  type Prompt,
  type Rng,
  type Side,
} from '../practice'
import type { PitchClass } from '../theory'
import { appStorage } from '../storage'
import { practiceStore, resolveAppPool } from './practiceStore'
import { settingsStore } from './settingsStore'

// How long an answer stays up before the next chord. Short whatever the
// auto-advance setting says: this is the one drill that should race along.
export const KNOWN_ADVANCE_MS = 500

// How long a run past its time may stand still before it is let go.
const RUN_REST_MS = 800

export interface KnownChord {
  key: string
  label: string
  // Left out again on the result.
  dropped: boolean
}

export interface KnownSession {
  side: Side
  presetName: string
  // `ready` waits for the first note, `later` lets a chord go, `done` is the
  // result.
  phase: 'ready' | 'asking' | 'right' | 'later' | 'done'
  prompt: Prompt | null
  // Counts the prompts, so that each starts its own clock on screen.
  ask: number
  // The chord's time is running: it is up and the last one's keys are off.
  timed: boolean
  withinMs: number
  known: readonly KnownChord[]
  // On the result: the chords that wait on a pass now, and whether there are
  // more worth asking.
  next: readonly string[]
  more: boolean
}

export interface KnownStoreState {
  session: KnownSession | null
  // Opens on the active preset, waiting for a note. Nothing when it has
  // nothing to ask.
  start(): void
  // Answers the wait, and goes on from a result with more to ask.
  go(): void
  onHeldChange(held: ReadonlySet<number>): void
  // Stops asking and shows the result; with nothing asked yet, closes.
  finish(): void
  // The keyboard is gone (§6.1): stops on the result, so that no chord is let
  // go behind the no-keyboard screen.
  interrupt(): void
  // Leaves a known chord out of what is passed, or takes it back in.
  toggle(key: string): void
  toggleAll(): void
  close(): void
}

export interface KnownStoreDeps {
  pool?: () => Pool
  save?: (record: PresetProgressRecord) => void
  side?: () => Side
  settings?: () => PracticeSettings
  rng?: Rng
  now?: () => number
}

export function createKnownStore({
  pool = () => practiceStore.getState().activePool(),
  save = (record) => practiceStore.getState().saveProgress(record),
  side = () => practiceStore.getState().side,
  settings = () => settingsStore.getState().settings,
  rng = Math.random,
  now = Date.now,
}: KnownStoreDeps = {}) {
  let finder = new KnownFinder([])
  // The pool as it was before, which the result's undo works from, and the
  // record last saved. Another window may have moved it on since.
  let before: Pool | null = null
  let saved = ''
  let roundEndsAt = 0
  // The run on screen is past its time, and how far it was when last looked at.
  let late = false
  let runAt = 0
  let timer: ReturnType<typeof setTimeout> | null = null

  const after = (ms: number, then: () => void) => {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      then()
    }, ms)
  }
  const stopTimer = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  return createStore<KnownStoreState>()((set, get) => {
    const patch = (fields: Partial<KnownSession>) => {
      const { session } = get()
      if (session !== null) set({ session: { ...session, ...fields } })
    }

    // What the result's undo may still replace: this preset, as last saved.
    const standing = () => {
      const { presetId, chordOrder, progressRecord } = pool()
      return JSON.stringify([presetId, chordOrder, progressRecord])
    }

    const store = (record: PresetProgressRecord) => {
      // Deleted in another window: the pool is another preset's now.
      if (pool().presetId !== before?.presetId) return
      save(record)
      saved = standing()
    }

    const named = (combo: Combo): Combo =>
      settings().randomRootNames ? pool().randomlyNamed(combo, rng) : combo

    const judge = new PromptJudge({
      settings: () => ({ ...settings(), autoAdvanceMs: KNOWN_ADVANCE_MS }),
      now,
      revealOnMisses: () => false,
      onState: (state) => judged(state),
      onAdvance: () => askNext(),
    })

    const judged = (state: LifecycleState) => {
      const { session } = get()
      if (session?.phase !== 'asking') return
      if (state.missCount > 0 || (late && state.phase === 'advancing')) {
        letGo()
      } else if (state.phase === 'advancing') {
        stopTimer()
        finder.answer(true)
        patch({ phase: 'right', known: keepKnown(session.known) })
      } else if (state.phase === 'armed' && !session.timed) {
        // Its time starts once the last chord's keys are off, or it would run
        // out on whoever holds a chord a little longer.
        patch({ timed: true })
        after(session.withinMs, timeUp)
      }
    }

    // Passes what was just found. Saved at once, like a rep on its ✔ (§6.2).
    const keepKnown = (known: readonly KnownChord[]): readonly KnownChord[] => {
      const key = finder.known.at(-1)
      if (key === undefined || known.some((chord) => chord.key === key)) {
        return known
      }
      store(pool().passKnown([key]).progressRecord)
      return [...known, { key, label: pool().label(key), dropped: false }]
    }

    // A run under way is not cut off, or its last notes would be the next one's
    // first: it is let go when it ends or stands still.
    const timeUp = () => {
      const played = judge.state.run?.played ?? 0
      if (played === runAt) {
        letGo()
        return
      }
      late = true
      runAt = played
      after(RUN_REST_MS, timeUp)
    }

    const letGo = () => {
      finder.answer(false)
      patch({ phase: 'later' })
      judge.stop()
      after(KNOWN_ADVANCE_MS, askNext)
    }

    const askNext = () => {
      const combo = now() < roundEndsAt ? finder.current() : null
      if (combo === null) {
        conclude()
        return
      }
      const prompt = pool().promptFor(named(combo))
      late = false
      runAt = 0
      patch({
        phase: 'asking',
        prompt,
        ask: (get().session?.ask ?? 0) + 1,
        timed: false,
        withinMs: knownWithinMs(comboKey(combo)),
      })
      judge.promptShown(prompt)
    }

    const waiting = (): string[] =>
      pool()
        .passList()
        .filter((chord) => chord.unlocked && !chord.passed && !chord.setAside)
        .map((chord) => chord.label)

    const conclude = () => {
      stopTimer()
      // Saved even with nothing found: from here on the preset has progress,
      // so it isn't offered this as a first thing again.
      if (finder.known.length === 0) store(pool().progressRecord)
      patch({
        phase: 'done',
        prompt: null,
        next: waiting(),
        more: finder.current() !== null,
      })
      judge.stop()
    }

    // The result with some chords left out: what was there before plus the
    // rest, so nothing a dropped one opened stays open.
    const keepOnly = (known: readonly KnownChord[]) => {
      if (before === null) return
      if (standing() !== saved) return
      const keys = known.filter((c) => !c.dropped).map((c) => c.key)
      store(before.passKnown(keys).progressRecord)
      patch({ known, next: waiting() })
    }

    return {
      session: null,

      start() {
        const active = pool()
        const items = active.showable
        if (items.length === 0) return
        stopTimer()
        finder = new KnownFinder(items)
        before = active
        set({
          session: {
            side: side(),
            presetName: active.preset.name,
            phase: 'ready',
            prompt: null,
            ask: 0,
            timed: false,
            withinMs: 0,
            known: [],
            next: [],
            more: false,
          },
        })
      },

      go() {
        const { session } = get()
        if (session?.phase !== 'ready' && session?.phase !== 'done') return
        roundEndsAt = now() + SHOW_ROUND_MS
        askNext()
      },

      onHeldChange(held) {
        const { session } = get()
        if (session === null) return
        judge.heldChange(held)
        if (session.phase === 'ready' && held.size > 0) get().go()
        // Still playing what was let go, a run most of all: the next one waits,
        // or these notes would be its first.
        if (session.phase === 'later' && held.size > 0) {
          after(KNOWN_ADVANCE_MS, askNext)
        }
      },

      finish() {
        const { session } = get()
        if (session === null || session.phase === 'done') return
        if (session.ask === 0) get().close()
        else conclude()
      },

      interrupt() {
        const phase = get().session?.phase
        if (phase !== undefined && phase !== 'ready' && phase !== 'done') {
          conclude()
        }
      },

      toggle(key) {
        const { session } = get()
        if (session?.phase !== 'done') return
        keepOnly(
          session.known.map((chord) =>
            chord.key === key ? { ...chord, dropped: !chord.dropped } : chord,
          ),
        )
      },

      toggleAll() {
        const { session } = get()
        if (session?.phase !== 'done') return
        const dropped = session.known.some((chord) => !chord.dropped)
        keepOnly(session.known.map((chord) => ({ ...chord, dropped })))
      },

      close() {
        stopTimer()
        set({ session: null })
        judge.stop()
      },
    }
  })
}

export const knownStore = createKnownStore()

export function useKnown<T>(selector: (state: KnownStoreState) => T): T {
  return useStore(knownStore, selector)
}

// Whether a preset has something to show (§5.5): `first` while it has no
// progress at all, when it is worth pointing out, `later` once it has some.
export function knownOffer(
  presetId: string,
  diatonicKey: PitchClass,
): 'first' | 'later' | null {
  if (resolveAppPool(presetId, diatonicKey).showable.length === 0) return null
  return appStorage.state.presetProgress[presetId] === undefined
    ? 'first'
    : 'later'
}
