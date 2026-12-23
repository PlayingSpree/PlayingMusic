// A sitting of Course (PIANO.md §6.11): a lesson learned hand by hand, then a
// whole progression played. A store of its own, like Reading's: there is no
// preset, prompt or combo in it. Practice minutes stay with practiceStore, since
// they count any playing (§7.6).

import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import { playNoteAt, silenceNotes } from '../../shared/audio/playNotes'
import { metronome } from '../audio/metronome'
import { playClock } from '../audio/playClock'
import {
  chordLoop,
  FIRST_CHORDS,
  getLesson,
  HandByHand,
  isUpToSpeed,
  nextTempo,
  planSitting,
  PlayThrough,
  readChord,
  rhythmLoop,
  startTempo,
  type BarRun,
  type CourseChord,
  type CourseRecord,
  type LoopState,
  type MomentMark,
  type Part,
  type PlacedBar,
  type PlayScore,
  type RhythmId,
  type RunSound,
  type Sitting,
  type Verdict,
} from '../practice/course'
import { appStorage, PersistedCourse } from '../storage'

// Sounds are given to the audio device this far ahead of the last moment it can
// still take, so a slow frame is never heard.
const AHEAD_MS = 150
// One that missed even that by more is left out, rather than played out of time.
const TOO_LATE_MS = 100
// From Start to the first bar.
const LEAD_MS = 600
// A clock that jumped this far was asleep: the music starts over. Up to here it
// goes on, since a busy computer is no reason to lose a whole play.
const CLOCK_GAP_MS = 3000

// The clock the music runs on, in ms. `now` is what is heard, `made` what the
// device has already taken.
export interface MusicClock {
  sync(): void
  now(): number
  at(eventTime: number): number
  made(): number
}

// Where the music is.
export interface Position {
  bar: PlacedBar
  count: number // from 0, -1 before the first
  marks: readonly MomentMark[]
  strays: readonly { count: number; kind: 'wrong' | 'extra' }[]
}

export type CourseSession = {
  sitting: Sitting
  beatsPerMinute: number // of the play
} & (
  | {
      // New chords, one by one, with no beat.
      phase: 'chords'
      chords: readonly CourseChord[]
      index: number
      wrong: readonly number[]
    }
  | {
      phase: 'learning'
      step: LoopState
      target: number // beats a minute
      position: Position
      next: PlacedBar | null
      // The next bar, up to where it is settled, that isn't like this one.
      coming: PlacedBar | null
      lastBar: { verdict: Verdict; part: Part } | null
    }
  | { phase: 'ready' } // the chart is up, and a key starts the count
  | {
      phase: 'playing'
      bar: number // of the chart, -1 while counting in
      count: number
      results: readonly (boolean | null)[]
    }
  | {
      phase: 'done'
      results: readonly (boolean | null)[]
      score: PlayScore
      upToSpeed: boolean
      nextTempo: number
    }
)

export interface CourseStoreState {
  record: CourseRecord
  // What Start plays; null until the player has a place.
  plan: Sitting | null
  session: CourseSession | null
  watch(id: string): void
  unwatch(id: string): void
  start(): void
  // One lesson, and which version of its rhythm.
  practice(id: string, rhythm?: RhythmId): void
  // From learning straight on to the progression.
  playNow(): void
  // Starts the count, as any key does.
  countIn(): void
  onceMore(): void
  end(): void
  // `at` is when the key moved, on performance.now()'s clock.
  onHeldChange(held: ReadonlySet<number>, at: number): void
  // Moves the music on. The Stage calls it every frame.
  tick(): void
  // Another window saved something (DESIGN.md §4).
  adoptSaved(): void
}

export interface CourseStoreDeps {
  saved?: Pick<
    PersistedCourse,
    'watch' | 'unwatch' | 'learned' | 'setTempo' | 'addSolidDay'
  > & { readonly record: CourseRecord }
  clock?: MusicClock
  random?: () => number
  sound?: (sound: RunSound) => void
  silence?: () => void
}

function playSound(sound: RunSound): void {
  // A little late, it starts now: a click begun in the past is half over.
  const when = playClock.toContext(Math.max(sound.at, playClock.made()))
  if (when === null) return
  if (sound.kind === 'click')
    metronome.tickAt(sound.accented ? 'bar' : 'beat', when)
  else {
    const { midi, lengthMs } = sound
    playNoteAt({ midi, atMs: 0, durationMs: lengthMs }, when)
  }
}

function silenceAll(): void {
  silenceNotes()
  metronome.cancel()
}

export function createCourseStore({
  saved = new PersistedCourse(appStorage),
  clock = playClock,
  random = Math.random,
  sound = playSound,
  silence = silenceAll,
}: CourseStoreDeps = {}) {
  let held: ReadonlySet<number> = new Set()
  // The hands have been up since the screen changed, so a key is meant for it.
  let armed = false
  let lesson: HandByHand | null = null
  let play: PlayThrough | null = null
  let tickedAt = 0
  let shown = ''
  let lastPiece: string | null = null

  const stop = () => {
    lesson = null
    play = null
    shown = ''
    silence()
  }

  const tempoOf = (rhythm: RhythmId) =>
    saved.record.tempos[rhythm] ?? startTempo(rhythm)

  return createStore<CourseStoreState>()((set, get) => {
    const plan = () => planSitting(saved.record, { random, notId: lastPiece })

    const adopt = () => set({ record: saved.record, plan: plan() })

    const change = (edit: () => void) => {
      edit()
      adopt()
    }

    const begin = (sitting: Sitting | null) => {
      stop()
      if (sitting === null) return
      if (!sitting.teach) showChart(sitting)
      else if (sitting.lesson.kind === 'chords') {
        armed = held.size === 0
        set({
          session: {
            sitting,
            beatsPerMinute: tempoOf(sitting.rhythm),
            phase: 'chords',
            chords: sitting.lesson.chords,
            index: 0,
            wrong: [],
          },
        })
      } else learn(sitting)
    }

    const firstBeat = (lead: number) => {
      clock.sync()
      tickedAt = clock.now()
      return clock.made() + lead
    }

    // From the top: two bars to listen to.
    const learn = (sitting: Sitting, from?: number) => {
      stop()
      const { rhythm } = sitting
      const [first, ...others] = FIRST_CHORDS
      if (first === undefined) return
      const loop =
        sitting.lesson.kind === 'chords'
          ? chordLoop(rhythm, sitting.lesson.chords)
          : rhythmLoop(
              rhythm,
              [first, ...others],
              saved.record.tempos[rhythm] ?? null,
            )
      lesson = new HandByHand(
        { ...loop, from: from ?? loop.from },
        firstBeat(LEAD_MS),
      )
      showLesson(sitting, lesson, clock.now())
    }

    const showLesson = (sitting: Sitting, hands: HandByHand, now: number) => {
      const { run, state } = hands
      const at = run.positionAt(now)
      const bar = at?.bar ?? run.bars[0]
      if (bar === undefined) return
      const later = run.bars.slice(bar.index + 1)
      set({
        session: {
          sitting,
          beatsPerMinute: bar.beatsPerMinute,
          phase: 'learning',
          step: state,
          target: hands.target,
          position: {
            bar,
            count: at?.count ?? -1,
            marks: run.marks(bar.index),
            strays: run.strays(bar.index),
          },
          next: later[0] ?? null,
          coming:
            later.find(
              (b) =>
                b.part !== bar.part || b.beatsPerMinute !== bar.beatsPerMinute,
            ) ?? null,
          lastBar: hands.lastBar,
        },
      })
    }

    // How far the hands got, unless they had got further before.
    const keepTempo = (sitting: Sitting) => {
      if (lesson === null || sitting.lesson.kind !== 'rhythm') return
      const { rhythm } = sitting
      const reached = Math.max(tempoOf(rhythm), lesson.state.beatsPerMinute)
      saved.setTempo(rhythm, reached)
    }

    const showChart = (sitting: Sitting) => {
      stop()
      armed = held.size === 0
      set({
        record: saved.record,
        session: {
          sitting,
          beatsPerMinute: tempoOf(sitting.rhythm),
          phase: 'ready',
        },
      })
    }

    const finishPlay = (
      { sitting, beatsPerMinute }: CourseSession,
      { score, results }: PlayThrough,
    ) => {
      const { lesson: own, rhythm, piece } = sitting
      const upToSpeed = isUpToSpeed(score, rhythm)
      const next = nextTempo(score, rhythm)
      saved.setTempo(rhythm, next)
      // Another version of a rhythm says nothing about the lesson's own.
      if (upToSpeed) {
        const ids = new Set([own.kind === 'chords' ? own.id : rhythm, rhythm])
        for (const id of ids) if (getLesson(id)) saved.addSolidDay(id)
      }
      lastPiece = piece.id
      play = null
      shown = ''
      set({
        session: {
          sitting,
          beatsPerMinute,
          phase: 'done',
          results: [...results],
          score,
          upToSpeed,
          nextTempo: next,
        },
      })
      adopt()
    }

    const giveSounds = (run: BarRun) => {
      const made = clock.made()
      for (const due of run.soundsUntil(made + AHEAD_MS)) {
        if (due.at >= made - TOO_LATE_MS) sound(due)
      }
    }

    // Whether anything on the screen is to change.
    const isNews = (...parts: unknown[]) => {
      const news = parts.join()
      if (news === shown) return false
      shown = news
      return true
    }

    const tickLesson = (sitting: Sitting, hands: HandByHand, now: number) => {
      hands.advance(now)
      if (hands.isOver(now)) {
        keepTempo(sitting)
        saved.learned(sitting.lesson.id)
        showChart(sitting)
        return
      }
      giveSounds(hands.run)
      const at = hands.run.positionAt(now)
      const { version, bars } = hands.run
      const last = hands.lastBar?.verdict.bar
      if (isNews(at?.bar.index, at?.count, version, bars.length, last)) {
        showLesson(sitting, hands, now)
      }
    }

    const tickPlay = (
      session: CourseSession,
      through: PlayThrough,
      now: number,
    ) => {
      through.advance(now)
      if (through.isOver) {
        finishPlay(session, through)
        return
      }
      giveSounds(through.run)
      const at = through.run.positionAt(now)
      const bar = (at?.bar.index ?? 0) - 1
      const count = at?.count ?? -1
      const { results } = through
      if (!isNews(bar, count, results.join())) return
      const { sitting, beatsPerMinute } = session
      set({
        session: {
          sitting,
          beatsPerMinute,
          phase: 'playing',
          bar,
          count,
          results: [...results],
        },
      })
    }

    return {
      record: saved.record,
      plan: plan(),
      session: null,

      watch: (id) => change(() => saved.watch(id)),
      unwatch: (id) => change(() => saved.unwatch(id)),

      start() {
        begin(get().plan)
      },

      practice(id, rhythm) {
        const own = getLesson(id)
        if (own === undefined) return
        const only = { lesson: own, ...(rhythm && { rhythm }) }
        begin(planSitting(saved.record, { random, only, notId: lastPiece }))
      },

      playNow() {
        const { session } = get()
        if (session === null) return
        keepTempo(session.sitting)
        showChart(session.sitting)
      },

      countIn() {
        const { session } = get()
        if (session?.phase !== 'ready') return
        const { sitting, beatsPerMinute } = session
        play = new PlayThrough(
          sitting.rhythm,
          sitting.piece.bars,
          beatsPerMinute,
          firstBeat(AHEAD_MS),
        )
        set({
          session: {
            sitting,
            beatsPerMinute,
            phase: 'playing',
            bar: -1,
            count: -1,
            results: play.results,
          },
        })
      },

      onceMore() {
        const { session } = get()
        if (session) showChart(session.sitting)
      },

      end() {
        const { session } = get()
        if (session) keepTempo(session.sitting)
        stop()
        set({ session: null })
        adopt()
      },

      onHeldChange(next, at) {
        const pressed = [...next].filter((note) => !held.has(note))
        held = next
        const { session } = get()
        if (session === null) return
        const run = lesson?.run ?? play?.run
        if (run) {
          for (const note of pressed) run.press(note, clock.at(at))
          return
        }
        if (next.size === 0) armed = true
        if (!armed) return
        if (session.phase === 'ready' && pressed.length > 0) get().countIn()
        if (session.phase !== 'chords') return
        const { chords, index, sitting } = session
        const chord = chords[index]
        if (chord === undefined) return
        const { right, wrong } = readChord(next, chord)
        if (!right) {
          set({ session: { ...session, wrong } })
          return
        }
        if (index + 1 < chords.length) {
          armed = false
          set({ session: { ...session, index: index + 1, wrong: [] } })
        } else learn(sitting)
      },

      tick() {
        const { session } = get()
        if (session === null || (lesson === null && play === null)) return
        clock.sync()
        const now = clock.now()
        const gap = now - tickedAt
        tickedAt = now
        if (gap > CLOCK_GAP_MS) {
          if (lesson) learn(session.sitting, lesson.state.beatsPerMinute)
          else showChart(session.sitting)
        } else if (lesson) tickLesson(session.sitting, lesson, now)
        else if (play) tickPlay(session, play, now)
      },

      adoptSaved: adopt,
    }
  })
}

export const courseStore = createCourseStore()

appStorage.onAdopt(() => courseStore.getState().adoptSaved())

export function useCourse<T>(selector: (state: CourseStoreState) => T): T {
  return useStore(courseStore, selector)
}
