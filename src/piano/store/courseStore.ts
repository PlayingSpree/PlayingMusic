// A sitting of Course (PIANO.md §6.11): a lesson learned hand by hand, older ones
// from memory, then a whole progression played. A store of its own, like Reading's: there is no
// preset, prompt or combo in it. Practice minutes stay with practiceStore, since
// they count any playing (§7.6).

import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import { goalMinutesNow } from '../../shared/appStore'
import { playNoteAt, silenceNotes } from '../../shared/audio/playNotes'
import { metronome } from '../audio/metronome'
import { playClock } from '../audio/playClock'
import { tuneNotes, type OwnProgression } from '../theory'
import {
  anotherPlay,
  ChangeLoop,
  chordLoop,
  chordsToLearnOn,
  FIRST_CHORDS,
  getLesson,
  HandByHand,
  isClean,
  isSolid,
  isUpToSpeed,
  LISTEN_BARS,
  minutesOf,
  newChords,
  nextTempo,
  planLesson,
  planSitting,
  PlayThrough,
  readChord,
  rhythmLoop,
  startTempo,
  type BarRun,
  type CourseChord,
  type CourseRecord,
  type HeldBack,
  type LoopState,
  type MomentMark,
  type Part,
  type PlacedBar,
  type PlayScore,
  type RhythmId,
  type RunSound,
  type Sitting,
  type SittingPart,
  type Verdict,
} from '../practice/course'
import { appStorage, PersistedCourse } from '../storage'
import { libraryStore } from './libraryStore'

// Sounds are given to the audio device this far ahead of the last moment it can
// still take, so a slow frame is never heard.
const AHEAD_MS = 150
// One that missed even that by more is left out, rather than played out of time.
const TOO_LATE_MS = 100
// Rhythms are learned in C.
const LEARNING_TUNE = tuneNotes(0, 'major')
// From Start to the first bar.
const LEAD_MS = 600
// A clock that jumped this far was asleep: the music starts over. Up to here it
// goes on, since a busy computer is no reason to lose a whole play.
const CLOCK_GAP_MS = 3000
// How long a chart can be read before it counts itself in, and how long a result
// stands before the next one. A key goes on at once.
const READY_MS = 6000
const DONE_MS = 8000
// The hands are still playing when the music ends: keys this soon after it aren't
// meant for what came up.
const SETTLE_MS = 1500
// Nobody is there when this many bars have gone by without a key.
const ABSENT_BARS = 4
// A new lesson is heard and tried before its time can run out.
const LEAST_NEW_BARS = LISTEN_BARS + 4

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

// What the part before came to, said on the next one's chart.
export type Before =
  | { kind: 'learned' | 'paused'; name: string }
  | { kind: 'quiet' } // nobody was there at the end of it
  | {
      kind: 'reviewed'
      name: string
      score: PlayScore
      solid: boolean // from now on
      due: string // the date it comes back
    }

export type CourseSession = {
  part: SittingPart
  // Which review this is, of how many.
  review: { number: number; of: number } | null
  beatsPerMinute: number // of the play
} & (
  | {
      // New chords, one by one, with no beat.
      phase: 'chords'
      chords: readonly CourseChord[]
      index: number
      wrong: readonly number[]
      otherShape: boolean // the chord, but not in the shape asked for
    }
  | {
      phase: 'learning'
      step: LoopState
      needed: number // clean bars in a row the step takes
      position: Position
      next: PlacedBar | null
      // The next bar, up to where it is settled, that isn't like this one.
      coming: PlacedBar | null
      lastBar: { verdict: Verdict; part: Part } | null
    }
  | {
      // The chart is up, and a key starts the count.
      phase: 'ready'
      goesOnIn: number | null // seconds; null when only a key does
      before: Before | null
    }
  | {
      phase: 'playing'
      bar: number // of the chart, -1 while counting in
      count: number
      results: readonly (boolean | null)[]
      // The beat grid, back for a review that isn't known by heart.
      grid: Position | null
    }
  | {
      // The change that held the play back, round and round.
      phase: 'change'
      change: HeldBack
      clean: number // passes in a row
      position: Position
      next: PlacedBar | null
      lastBar: Verdict | null
    }
  | {
      phase: 'done'
      results: readonly (boolean | null)[]
      score: PlayScore
      upToSpeed: boolean
      nextTempo: number
      heldBack: HeldBack | null
      // What comes next while the sitting has time left, and in how many seconds.
      upNext: SittingPart | null
      goesOnIn: number | null
    }
)

const chordsIn = ({ lesson, piece }: SittingPart) =>
  newChords(lesson, FIRST_CHORDS, piece.round ?? [])

export interface CourseStoreState {
  record: CourseRecord
  today: string // as the plan has it
  // What Start plays; null until the player has a place.
  plan: Sitting | null
  session: CourseSession | null
  watch(id: string): void
  unwatch(id: string): void
  // For the routine (PIANO.md §6.13), planned for its minutes instead of the
  // goal's, and one more Play follows until finish().
  start(routineMinutes?: number): void
  // Stops on the chart played last, with nothing to follow by itself. False when
  // no Play has been played through, so there is none to show.
  finish(): boolean
  // One lesson, and which version of its rhythm.
  practice(id: string, rhythm?: RhythmId): void
  // On to what a key would lead to, or out of the new lesson.
  goOn(): void
  onceMore(): void
  setTune(on: boolean): void
  // Plans again, for a new day, goal or progression.
  refresh(): void
  end(): void
  // `at` is when the key moved, on performance.now()'s clock.
  onHeldChange(held: ReadonlySet<number>, at: number): void
  // Moves the music on, or a wait. The Stage calls it every frame.
  tick(): void
  // The page is hidden: nothing rings on.
  hush(): void
  // Another window saved something (DESIGN.md §4).
  adoptSaved(): void
}

export interface CourseStoreDeps {
  saved?: Pick<
    PersistedCourse,
    | 'watch'
    | 'unwatch'
    | 'learned'
    | 'meet'
    | 'setTempo'
    | 'addSolidDay'
    | 'reviewed'
    | 'setTune'
    | 'today'
  > & { readonly record: CourseRecord }
  clock?: MusicClock
  minutes?: () => number // the daily goal
  own?: () => readonly OwnProgression[]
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
  minutes = goalMinutesNow,
  own = () => libraryStore.getState().customProgressions,
  random = Math.random,
  sound = playSound,
  silence = silenceAll,
}: CourseStoreDeps = {}) {
  let held: ReadonlySet<number> = new Set()
  // The hands have been up since the screen changed, so a key is meant for it.
  let armed = false
  let deafUntil = 0
  let lastKeyAt = -Infinity // since the music began
  // What is running: at most one of the three.
  let lesson: HandByHand | null = null
  let play: PlayThrough | null = null
  let loop: ChangeLoop | null = null
  // Or a wait, until then.
  let goesOnAt: number | null = null
  let tickedAt = 0
  let shown = ''
  // The sitting, its part in hand, and every play it has had.
  let sitting: Sitting | null = null
  let index = 0
  let startedAt = 0
  let plays: SittingPart[] = []
  let songTempo = 0 // of the last one
  let lastDone: Extract<CourseSession, { phase: 'done' }> | null = null
  let goesOn = false // whatever the time

  const stop = () => {
    if (lesson || play || loop) deafUntil = clock.now() + SETTLE_MS
    lesson = null
    play = null
    loop = null
    goesOnAt = null
    shown = ''
    silence()
  }

  const tempoOf = (rhythm: RhythmId) =>
    saved.record.tempos[rhythm] ?? startTempo(rhythm)

  return createStore<CourseStoreState>()((set, get) => {
    const plan = (length = minutes()) =>
      planSitting(saved.record, {
        random,
        own: own(),
        today: saved.today(),
        minutes: length,
      })

    const adopt = () =>
      set({ record: saved.record, today: saved.today(), plan: plan() })

    const change = (edit: () => void) => {
      edit()
      adopt()
    }

    // What every phase of a part has.
    const about = (
      part: SittingPart,
      beatsPerMinute = tempoOf(part.rhythm),
    ) => {
      const reviews = sitting?.parts.filter(({ kind }) => kind === 'review')
      const at = reviews?.indexOf(part) ?? -1
      return {
        part,
        beatsPerMinute,
        review:
          reviews && at >= 0 ? { number: at + 1, of: reviews.length } : null,
      }
    }

    const begin = (planned: Sitting | null) => {
      stop()
      sitting = planned
      index = 0
      plays = []
      lastDone = null
      goesOn = false
      deafUntil = 0
      clock.sync()
      startedAt = clock.now()
      beginPart(null)
    }

    const beginPart = (before: Before | null) => {
      const part = sitting?.parts[index]
      if (part === undefined) return
      if (part.kind !== 'new') showChart(part, { before })
      else if (part.lesson.kind === 'rhythm') learn(part)
      else {
        const { chords } = chordsIn(part)
        const met = saved.record.met?.[part.lesson.id] ?? 0
        if (met >= chords.length) {
          learn(part)
          return
        }
        stop()
        armed = held.size === 0
        set({
          session: {
            ...about(part),
            phase: 'chords',
            chords,
            index: met,
            wrong: [],
            otherShape: false,
          },
        })
      }
    }

    // Whether the new lesson has had its share of the sitting.
    const isTimeUp = (at: number) =>
      at >= startedAt + (sitting?.newMinutes ?? Infinity) * 60_000

    const nextPart = (before: Before | null) => {
      index++
      beginPart(before)
    }

    const firstBeat = (lead: number) => {
      clock.sync()
      tickedAt = clock.now()
      lastKeyAt = -Infinity
      return clock.made() + lead
    }

    const waitFor = (ms: number) => {
      clock.sync()
      tickedAt = clock.now()
      goesOnAt = tickedAt + ms
      return Math.ceil(ms / 1000)
    }

    // From the top: two bars to listen to.
    const learn = (part: SittingPart, from?: number) => {
      stop()
      const { rhythm } = part
      const [first, ...others] = chordsToLearnOn(rhythm)
      if (first === undefined) return
      const steps =
        part.lesson.kind === 'rhythm'
          ? rhythmLoop(
              rhythm,
              [first, ...others],
              saved.record.tempos[rhythm] ?? null,
            )
          : chordLoop(rhythm, chordsIn(part).loop)
      lesson = new HandByHand(
        { ...steps, from: from ?? steps.from, tune: LEARNING_TUNE },
        firstBeat(LEAD_MS),
      )
      showLesson(part, lesson, clock.now())
    }

    const positionOf = (run: BarRun, now: number): Position | null => {
      const at = run.positionAt(now)
      const bar = at?.bar ?? run.bars[0]
      return bar
        ? {
            bar,
            count: at?.count ?? -1,
            marks: run.marks(bar.index),
            strays: run.strays(bar.index),
          }
        : null
    }

    const showLesson = (part: SittingPart, hands: HandByHand, now: number) => {
      const { run, state } = hands
      const position = positionOf(run, now)
      if (position === null) return
      const { bar } = position
      const later = run.bars.slice(bar.index + 1)
      set({
        session: {
          ...about(part, bar.beatsPerMinute),
          phase: 'learning',
          step: state,
          needed: hands.needed,
          position,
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
    const keepTempo = () => {
      const part = get().session?.part
      if (lesson === null || part?.lesson.kind !== 'rhythm') return
      const { rhythm } = part
      const reached = Math.max(tempoOf(rhythm), lesson.state.beatsPerMinute)
      saved.setTempo(rhythm, reached)
    }

    const showChart = (
      part: SittingPart,
      {
        before = null,
        beatsPerMinute,
        waits = false,
      }: {
        before?: Before | null
        beatsPerMinute?: number
        waits?: boolean
      } = {},
    ) => {
      stop()
      armed = held.size === 0
      set({
        record: saved.record,
        today: saved.today(),
        session: {
          ...about(part, beatsPerMinute),
          phase: 'ready',
          goesOnIn: waits ? null : waitFor(READY_MS),
          before,
        },
      })
    }

    const countIn = (session: CourseSession) => {
      const { part, review, beatsPerMinute } = session
      if (session.phase === 'ready' && session.goesOnIn === null) {
        // Nobody was there, and that is no part of the sitting.
        clock.sync()
        startedAt += clock.now() - tickedAt
      }
      stop()
      play = new PlayThrough(
        part.rhythm,
        part.piece.bars,
        beatsPerMinute,
        firstBeat(AHEAD_MS),
        part.piece.tune,
        part.piece.tuneNotes,
      )
      set({
        session: {
          part,
          review,
          beatsPerMinute,
          phase: 'playing',
          bar: -1,
          count: -1,
          results: play.results,
          grid: null,
        },
      })
    }

    // Writes down what a play came to.
    const keepPlay = (
      { lesson: own, rhythm, piece, kind }: SittingPart,
      score: PlayScore,
    ) => {
      const upToSpeed = isUpToSpeed(score, rhythm)
      const next = nextTempo(score, rhythm, { review: kind === 'review' })
      saved.setTempo(rhythm, next)
      // Another version of a rhythm says nothing about the lesson's own.
      const isOwn = own.kind !== 'rhythm' || own.rhythm === rhythm
      if (upToSpeed) {
        const ids = new Set([isOwn ? own.id : rhythm, rhythm])
        for (const id of ids) if (getLesson(id)) saved.addSolidDay(id)
      }
      // Solid, so there is nothing new in it, however it got there.
      if (isSolid(saved.record, own.id)) saved.learned(own.id)
      if (isOwn) {
        saved.reviewed(own.id, { clean: isClean(score), piece: piece.id })
      }
      return { upToSpeed, nextTempo: next }
    }

    // One more song while the sitting has room for it, or until the routine's Next.
    const upNext = (): SittingPart | null => {
      if (sitting === null) return null
      if (goesOn) {
        const part = anotherPlay(saved.record, plays, { random, own: own() })
        return part ?? plays.at(-1) ?? null
      }
      const left = sitting.minutes - (clock.now() - startedAt) / 60_000
      if (left <= 0) return null
      const part = anotherPlay(saved.record, plays, { random, own: own() })
      return part && minutesOf(saved.record, part) <= left ? part : null
    }

    const finishPlay = (session: CourseSession, through: PlayThrough) => {
      const { part, review, beatsPerMinute } = session
      const { score, results } = through
      const wasSolid = isSolid(saved.record, part.lesson.id)
      const came = keepPlay(part, score)
      const { id, name } = part.lesson
      if (part.kind === 'review') {
        nextPart({
          kind: 'reviewed',
          name,
          score,
          solid: !wasSolid && isSolid(saved.record, id),
          due: saved.record.reviews[id]?.due ?? '',
        })
        return
      }
      plays.push(part)
      songTempo = beatsPerMinute
      const next = upNext()
      stop()
      armed = held.size === 0
      lastDone = {
        part,
        review,
        beatsPerMinute,
        phase: 'done',
        results: [...results],
        score,
        ...came,
        heldBack: through.heldBack,
        upNext: next,
        goesOnIn: next && waitFor(DONE_MS),
      }
      set({ session: lastDone })
      adopt()
    }

    const loopChange = (session: CourseSession, heldBack: HeldBack) => {
      const { part, beatsPerMinute } = session
      stop()
      loop = new ChangeLoop(
        part.rhythm,
        [heldBack.from, heldBack.to],
        beatsPerMinute,
        firstBeat(AHEAD_MS),
        part.piece.tuneNotes,
      )
      showLoop(part, loop, heldBack, clock.now())
    }

    // The song once more, no faster than it just went.
    const showSongAgain = (part: SittingPart, waits = false) =>
      showChart(part, {
        waits,
        beatsPerMinute: Math.min(tempoOf(part.rhythm), songTempo),
      })

    const showLoop = (
      part: SittingPart,
      { run, clean, lastBar }: ChangeLoop,
      heldBack: HeldBack,
      now: number,
    ) => {
      const position = positionOf(run, now)
      if (position === null) return
      set({
        session: {
          ...about(part, position.bar.beatsPerMinute),
          phase: 'change',
          change: heldBack,
          clean,
          position,
          next: run.bars[position.bar.index + 1] ?? null,
          lastBar,
        },
      })
    }

    const giveSounds = (run: BarRun) => {
      const made = clock.made()
      const { tune } = saved.record
      for (const due of run.soundsUntil(made + AHEAD_MS)) {
        if (due.kind === 'note' && due.tune && !tune) continue
        if (due.at >= made - TOO_LATE_MS) sound(due)
      }
    }

    // How many whole bars have gone by since the last key, or since the one that
    // counted in. A bar left to a tune says nothing: resting there is right.
    const quietBars = ({ bars }: BarRun, now: number) =>
      bars.filter(({ index, at, countMs, meter, notes }) => {
        const over = at + meter.counts * countMs <= now
        const asks = notes.some(({ optional }) => !optional)
        return index > 0 && at > lastKeyAt && over && asks
      }).length

    // Whether anything on the screen is to change.
    const isNews = (...parts: unknown[]) => {
      const news = parts.join()
      if (news === shown) return false
      shown = news
      return true
    }

    const tickLesson = (part: SittingPart, hands: HandByHand, now: number) => {
      hands.advance(now)
      const { name } = part.lesson
      if (hands.isOver(now)) {
        keepTempo()
        saved.learned(part.lesson.id)
        nextPart({ kind: 'learned', name })
        return
      }
      const at = hands.run.positionAt(now)
      const bar = at?.bar.index ?? 0
      if (isTimeUp(at?.bar.at ?? 0) && bar >= LEAST_NEW_BARS) {
        keepTempo()
        nextPart({ kind: 'paused', name })
        return
      }
      giveSounds(hands.run)
      const { version, bars } = hands.run
      const last = hands.lastBar?.verdict.bar
      if (isNews(bar, at?.count, version, bars.length, last)) {
        showLesson(part, hands, now)
      }
    }

    const tickPlay = (
      session: CourseSession,
      through: PlayThrough,
      now: number,
    ) => {
      const { part, review, beatsPerMinute } = session
      through.advance(now)
      const position = positionOf(through.run, now)
      const bar = (position?.bar.index ?? 0) - 1
      // Without a key from the start it is over at once, but for a tune, which
      // can be listened to. Later on a player may only be lost, so it goes on.
      const listens = part.piece.tune !== undefined && saved.record.tune
      const over = through.isOver || (!through.touched && !listens)
      if (over && quietBars(through.run, now) >= ABSENT_BARS) {
        const before = { kind: 'quiet' } as const
        showChart(part, { before, beatsPerMinute, waits: true })
        return
      }
      if (through.isOver) {
        finishPlay(session, through)
        return
      }
      giveSounds(through.run)
      const count = position?.count ?? -1
      const { results, needsGrid } = through
      const grid = part.kind === 'review' && needsGrid ? position : null
      if (!isNews(bar, count, results.join(), grid && through.run.version))
        return
      set({
        session: {
          part,
          review,
          beatsPerMinute,
          phase: 'playing',
          bar,
          count,
          results: [...results],
          grid,
        },
      })
    }

    const tickLoop = (
      session: CourseSession,
      round: ChangeLoop,
      now: number,
    ) => {
      if (session.phase !== 'change') return
      round.advance(now)
      if (round.isOver(now)) {
        showSongAgain(session.part)
        return
      }
      if (quietBars(round.run, now) >= ABSENT_BARS) {
        showSongAgain(session.part, true)
        return
      }
      giveSounds(round.run)
      const at = round.run.positionAt(now)
      const { version, bars } = round.run
      if (isNews(at?.bar.index, at?.count, version, bars.length, round.clean)) {
        showLoop(session.part, round, session.change, now)
      }
    }

    // On a chart or a result: goes on by itself when its time is up.
    const tickWait = (session: CourseSession, at: number, now: number) => {
      if (now >= at) {
        leave(session)
        return
      }
      const goesOnIn = Math.ceil((at - now) / 1000)
      if (session.phase !== 'ready' && session.phase !== 'done') return
      if (session.goesOnIn !== goesOnIn)
        set({ session: { ...session, goesOnIn } })
    }

    const leave = (session: CourseSession) => {
      if (session.phase === 'ready') countIn(session)
      if (session.phase === 'done' && session.upNext) showChart(session.upNext)
    }

    return {
      record: saved.record,
      today: saved.today(),
      plan: plan(),
      session: null,

      watch: (id) => change(() => saved.watch(id)),
      unwatch: (id) => change(() => saved.unwatch(id)),
      refresh: adopt,

      start(routineMinutes) {
        if (get().today !== saved.today()) adopt()
        const inRoutine = routineMinutes !== undefined
        begin(inRoutine ? plan(routineMinutes) : get().plan)
        goesOn = inRoutine
      },

      finish() {
        keepTempo()
        stop()
        if (lastDone === null) return false
        armed = held.size === 0
        set({ session: { ...lastDone, upNext: null, goesOnIn: null } })
        adopt()
        return true
      },

      practice(id, rhythm) {
        const picked = getLesson(id)
        if (picked === undefined) return
        const options = { random, own: own() }
        begin(planLesson(saved.record, picked, options, rhythm))
      },

      goOn() {
        const { session } = get()
        if (session === null) return
        if (session.part.kind === 'new') {
          keepTempo()
          nextPart(null)
        } else if (session.phase === 'change') showSongAgain(session.part)
        else leave(session)
      },

      onceMore() {
        const { session } = get()
        if (session) showChart(session.part)
      },

      setTune(on) {
        saved.setTune(on)
        set({ record: saved.record })
      },

      end() {
        keepTempo()
        stop()
        sitting = null
        set({ session: null })
        adopt()
      },

      onHeldChange(next, at) {
        const pressed = [...next].filter((note) => !held.has(note))
        held = next
        const { session } = get()
        if (session === null) return
        const running = lesson?.run ?? play ?? loop?.run
        if (running) {
          if (pressed.length > 0) lastKeyAt = clock.at(at)
          for (const note of pressed) running.press(note, clock.at(at))
          return
        }
        if (next.size === 0) armed = true
        if (clock.at(at) < deafUntil) {
          armed = next.size === 0
          return
        }
        if (!armed) return
        if (session.phase === 'done' && pressed.length > 0) {
          if (session.heldBack) loopChange(session, session.heldBack)
          else leave(session)
        }
        if (session.phase === 'ready' && pressed.length > 0) countIn(session)
        if (session.phase !== 'chords') return
        const { chords, index: place, part } = session
        const chord = chords[place]
        if (chord === undefined) return
        const { right, wrong, otherShape } = readChord(next, chord)
        if (!right) {
          set({ session: { ...session, wrong, otherShape } })
          return
        }
        // A circle drill is another one the next time, so it isn't gone on with.
        const { id, name, kind } = part.lesson
        if (kind === 'chords') saved.meet(id, place + 1)
        if (place + 1 === chords.length) learn(part)
        else if (kind === 'chords' && isTimeUp(clock.now())) {
          nextPart({ kind: 'paused', name })
        } else {
          armed = false
          set({
            session: {
              ...session,
              index: place + 1,
              wrong: [],
              otherShape: false,
            },
          })
        }
      },

      tick() {
        const { session } = get()
        if (session === null) return
        if (!lesson && !play && !loop && goesOnAt === null) return
        clock.sync()
        const now = clock.now()
        const gap = now - tickedAt
        tickedAt = now
        const { part, beatsPerMinute } = session
        if (gap > CLOCK_GAP_MS) {
          // The time away is no part of the sitting.
          startedAt += gap
          if (goesOnAt !== null) goesOnAt += gap
          if (lesson) learn(part, lesson.state.beatsPerMinute)
          else if (play) showChart(part, { beatsPerMinute })
          else if (session.phase === 'change')
            loopChange(session, session.change)
        } else if (lesson) tickLesson(part, lesson, now)
        else if (play) tickPlay(session, play, now)
        else if (loop) tickLoop(session, loop, now)
        else if (goesOnAt !== null) tickWait(session, goesOnAt, now)
      },

      hush: silence,

      adoptSaved: adopt,
    }
  })
}

export const courseStore = createCourseStore()

appStorage.onAdopt(() => courseStore.getState().adoptSaved())
// The library may hear of another window's change only after this store.
libraryStore.subscribe((next, prev) => {
  if (next.customProgressions !== prev.customProgressions)
    courseStore.getState().refresh()
})

export function useCourse<T>(selector: (state: CourseStoreState) => T): T {
  return useStore(courseStore, selector)
}
