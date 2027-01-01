// A reading session (PIANO.md §6.8): one new page after another at the player's
// level, followed and graded. A store of its own beside practiceStore: a page
// has no preset, prompt or combo, so none of that machinery applies. Practice
// minutes stay there, since they count any playing (§7.6).

import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import { playNotes, silenceNotes } from '../../shared/audio/playNotes'
import type { PlayedNote } from '../../shared/audio/notePlayer'
import { localDateKey } from '../../shared/days'
import { metronome } from '../audio/metronome'
import {
  BeatFollower,
  CLOCK_GAP_MS,
  isBeat,
  READY,
  type BeatClock,
  type BeatState,
} from '../practice/beat'
import {
  ScoreFollower,
  TOGETHER_MS,
  type FollowState,
} from '../practice/follow'
import {
  addTallies,
  beatResult,
  EMPTY_TALLY,
  generatePage,
  levelOffer,
  newSeed,
  pageResult,
  PLACEMENT_BARS,
  PLACEMENT_PAGES,
  PLACEMENT_START,
  placementOutcome,
  placeNext,
  readingGrade,
  readingLevel,
  type HardSkill,
  type LevelOffer,
  type PageOptions,
  type PageResult,
  type PlacementOutcome,
  type ReadingPage,
  type ReadingTally,
} from '../practice/reading'
import type { ComboGrade } from '../practice'
import {
  appStorage,
  hardLately,
  pagesRead,
  PersistedReading,
  readingBaseline,
  type ReadingChoices,
  type ReadingRecord,
} from '../storage'
import { ReadOnFollower } from '../practice/readOn'
import { barTicks, beatTicks, spotsOf, type Score, type Spot } from '../theory'

// What a page should sound like when the app plays it: a plain walking pace.
const LISTEN_BPM = 72
const LISTEN_COMPOUND_BPM = 54

// Any key goes on from a grade once the hands have been off the keys this long,
// counted from the grade at the earliest. To a beat the player may still be
// behind, with the page's last notes to come: then it is this many beats, as
// long as any wait between the last few notes of a page.
const REST_MS = 500
const REST_BEATS = 2

export interface GradedPage {
  result: PageResult
  grade: ComboGrade
}

export interface ReadingSession {
  // Finding a level reads short pages and grades none of them.
  finding: boolean
  // Nothing says what goes wrong until the grade. The page's own, since another
  // window can change the choice while it is played.
  unmarked: boolean
  page: ReadingPage
  spots: readonly Spot[]
  // How far the page is: at the player's own speed, or to a beat.
  follow: FollowState | BeatState
  clock: BeatClock | null // null at the player's own speed
  // Null while the page is being played.
  graded: GradedPage | null
  // The page is graded and the player has stopped playing, so any key goes on.
  armed: boolean
  // One more go: which one this is, and what the first came to.
  go: 1 | 2
  first: GradedPage | null
  done: number // pages finished
  tally: ReadingTally
}

export interface ReadingReport {
  level: number
  tally: ReadingTally
  grade: ComboGrade
  // Earlier days at this level; null on the first.
  baseline: ReadingTally | null
  hard: readonly HardSkill[]
  offer: LevelOffer
  lifetimePages: number
}

export interface ReadingStoreState extends ReadingChoices {
  session: ReadingSession | null
  report: ReadingReport | null
  // The level Find my level came to, until its screen is left.
  found: number | null
  // Opened by the routine (PIANO.md §6.13), so the length picked is set aside.
  inRoutine: boolean
  choose(patch: Partial<ReadingChoices>): void
  // A fresh session at the picked level; nothing without one.
  start(options?: { inRoutine?: boolean }): void
  findLevel(): void
  // Gives up on a page while finding a level, which says as much as playing it.
  tooHard(): void
  // On from a graded page: its second go, the next one, or the end.
  next(): void
  // Past the second go.
  skipGo(): void
  // Grades a page without marks as far as it was played, for a player who lost
  // their place: with nothing on it, it can't show where it is.
  gradeNow(): void
  // To the Report, or back Home with no page finished.
  end(): void
  dismissReport(): void
  // Takes up the Report's offer.
  takeOffer(): void
  onHeldChange(held: ReadonlySet<number>): void
  // Moves the beat on, and sees when a graded page's hands have rested. The
  // Stage calls it every frame while either is due.
  tick(): void
  // Plays the graded page as written.
  listen(): void
  // Another window saved something (DESIGN.md §4).
  adoptSaved(): void
}

export interface ReadingStoreDeps {
  saved?: Pick<PersistedReading, 'choose' | 'addPage'> & {
    readonly record: ReadingRecord
  }
  now?: () => number
  today?: () => string
  seed?: () => number
  random?: () => number
  play?: (notes: readonly PlayedNote[]) => void
  silence?: () => void
  click?: (accented: boolean) => void
}

export function scoreSound(score: Score): PlayedNote[] {
  const compound = score.time.beatValue === 8
  const beatMs = 60_000 / (compound ? LISTEN_COMPOUND_BPM : LISTEN_BPM)
  const tickMs = beatMs / beatTicks(score.time)
  return spotsOf(score).flatMap(({ bar, at, notes }) =>
    notes.map(({ note, hand, event }) => {
      const ticks = score.bars[bar]?.[hand][event]?.ticks ?? 0
      return {
        midi: note.midi,
        atMs: at * tickMs,
        // Let go just before the next, so a repeated note is heard as two.
        durationMs: ticks * tickMs * 0.92,
      }
    }),
  )
}

const choicesOf = ({
  level,
  length,
  vanish,
  again,
  beat,
  unmarked,
  tempo,
}: ReadingRecord): ReadingChoices => ({
  level,
  length,
  vanish,
  again,
  beat,
  unmarked,
  tempo,
})

// After how many pages the session is over; null is no limit.
export const pagesToRead = ({
  length,
  inRoutine,
}: Pick<ReadingStoreState, 'length' | 'inRoutine'>): number | null =>
  inRoutine ? null : length

// How many of the page's bars have been entered, and so vanish.
export function barsEntered({ follow, spots }: ReadingSession): number {
  const last = isBeat(follow) ? follow.entered : follow.position - 1
  return (spots[last]?.bar ?? -1) + 1
}

export function createReadingStore({
  saved = new PersistedReading(appStorage),
  now = () => performance.now(),
  today = () => localDateKey(new Date()),
  seed = newSeed,
  random = Math.random,
  play = playNotes,
  silence = silenceNotes,
  click = (accented) => metronome.tick(accented),
}: ReadingStoreDeps = {}) {
  let held: ReadonlySet<number> = new Set()
  // At the player's own speed: one that waits, or without marks one that reads on.
  let follower: ScoreFollower | ReadOnFollower | null = null
  // To a beat: the follower, when its first downbeat is, and the beat last
  // clicked.
  let beat: BeatFollower | null = null
  let downbeatAt = 0
  let clicked = 0
  let tickedAt = 0
  // Since when a graded page's player has been resting; null before the hands
  // came up.
  let restingSince: number | null = null
  // The keys of the press that went on, and when the last of them went down.
  // They are no notes of the page they led to.
  let spent: ReadonlySet<number> = new Set()
  let spentAt = -Infinity

  return createStore<ReadingStoreState>()((set, get) => {
    // Puts a page on the Stage, ready to be played from its start.
    const place = (
      page: ReadingPage,
      rest: Pick<ReadingSession, 'finding' | 'go' | 'first' | 'done' | 'tally'>,
    ) => {
      silence()
      const spots = spotsOf(page.score)
      const toBeat = get().beat && !rest.finding
      const unmarked = get().unmarked && !rest.finding
      const notes = spots.map((spot) => spot.notes.map(({ note }) => note.midi))
      follower = null
      beat = null
      let follow: FollowState | BeatState
      if (toBeat) {
        const beatMs = 60_000 / get().tempo
        const tickMs = beatMs / beatTicks(page.score.time)
        beat = new BeatFollower(
          spots.map(({ at }, i) => ({
            atMs: at * tickMs,
            notes: notes[i] ?? [],
          })),
          beatMs,
          held,
        )
        follow = beat.state
      } else {
        follower = unmarked
          ? new ReadOnFollower(notes, held)
          : new ScoreFollower(notes, held)
        follow = follower.state
      }
      set({
        session: {
          ...rest,
          unmarked,
          page,
          spots,
          follow,
          clock: toBeat ? READY : null,
          graded: null,
          armed: false,
        },
      })
    }

    // The next page leans on one of the three things read worst lately.
    const deal = (level: number, done: number, tally: ReadingTally) => {
      const hard = hardLately(saved.record, level).slice(0, 3)
      const lean = hard[Math.floor(random() * hard.length)]?.id ?? null
      place(generatePage(level, seed(), { lean }), {
        finding: false,
        go: 1,
        first: null,
        done,
        tally,
      })
    }

    const dealFinding = (level: number, done: number) => {
      const options: PageOptions = { bars: PLACEMENT_BARS }
      place(generatePage(level, seed(), options), {
        finding: true,
        go: 1,
        first: null,
        done,
        tally: EMPTY_TALLY,
      })
    }

    const afterFinding = (
      { page, done }: ReadingSession,
      outcome: PlacementOutcome,
    ) => {
      const read = done + 1
      const level = placeNext(page.level, outcome, read)
      if (read < PLACEMENT_PAGES) {
        dealFinding(level, read)
        return
      }
      clear()
      get().choose({ level })
      set({ session: null, found: level })
    }

    const clear = () => {
      follower = null
      beat = null
      silence()
    }

    const finishPage = (
      session: ReadingSession,
      follow: FollowState | BeatState,
      result: PageResult,
    ) => {
      const { page, finding, go } = session
      const grade =
        readingGrade(result.tally, readingLevel(page.level).slowPace) ?? 'F'
      const counts = go === 1 && !finding
      if (counts) saved.addPage(page.level, result.tally, grade)
      restingSince = held.size === 0 ? now() : null
      set({
        session: {
          ...session,
          follow,
          graded: { result, grade },
          done: session.done + (counts ? 1 : 0),
          tally: counts
            ? addTallies(session.tally, result.tally)
            : session.tally,
        },
      })
    }

    // At the player's own speed, the page is graded once it is done.
    const followed = (session: ReadingSession, follow: FollowState) => {
      if (follow === session.follow) return
      if (follow.done) {
        const result = pageResult(session.page.score, follow.played)
        finishPage(session, follow, result)
      } else {
        set({ session: { ...session, follow } })
      }
    }

    // Whether the player has stopped playing a graded page.
    const rested = ({ follow, spots }: ReadingSession, at: number) => {
      if (restingSince === null) return false
      const atTheEnd =
        !isBeat(follow) ||
        [1, 2].every((back) => follow.hit.has(spots.length - back))
      const rest = atTheEnd
        ? REST_MS
        : Math.max(REST_MS, (REST_BEATS * 60_000) / get().tempo)
      return at - restingSince >= rest
    }

    const goOn = ({ page, done, tally }: ReadingSession) => {
      const length = pagesToRead(get())
      if (length !== null && done >= length) conclude()
      else deal(page.level, done, tally)
    }

    const conclude = () => {
      const { session } = get()
      clear()
      if (session === null) return
      const { level } = session.page
      const { tally } = session
      const grade = readingGrade(tally, readingLevel(level).slowPace)
      const { record } = saved
      set({
        session: null,
        report:
          grade === null
            ? null
            : {
                level,
                tally,
                grade,
                baseline: readingBaseline(record, level, today()),
                hard: hardLately(record, level).slice(0, 3),
                offer: levelOffer(level, record.recent),
                lifetimePages: pagesRead(record),
              },
      })
    }

    const countIn = (session: ReadingSession) => {
      const { time } = session.page.score
      const beats = barTicks(time) / beatTicks(time)
      const at = now()
      downbeatAt = at + (beats * 60_000) / get().tempo
      tickedAt = at
      clicked = -beats
      click(true)
      set({ session: { ...session, clock: { phase: 'counting', count: 1 } } })
    }

    return {
      ...choicesOf(saved.record),
      session: null,
      report: null,
      found: null,
      inRoutine: false,

      choose(patch) {
        saved.choose(patch)
        set(choicesOf(saved.record))
      },

      start({ inRoutine = false } = {}) {
        const { level } = get()
        set({ report: null, found: null, inRoutine })
        if (level !== null) deal(level, 0, EMPTY_TALLY)
      },

      findLevel() {
        set({ report: null, found: null, inRoutine: false })
        dealFinding(PLACEMENT_START, 0)
      },

      tooHard() {
        const { session } = get()
        if (session?.finding) afterFinding(session, 'hard')
      },

      next() {
        const { session, again } = get()
        if (session === null || session.graded === null) return
        if (session.finding) {
          afterFinding(session, placementOutcome(session.graded.grade))
        } else if (again && session.go === 1) {
          const { page, done, tally, graded } = session
          place(page, { finding: false, go: 2, first: graded, done, tally })
        } else {
          goOn(session)
        }
      },

      skipGo() {
        const { session } = get()
        if (session?.graded) goOn(session)
      },

      gradeNow() {
        const { session } = get()
        if (session === null || session.graded !== null) return
        if (!(follower instanceof ReadOnFollower)) return
        if (session.follow.position > 0) followed(session, follower.finish())
      },

      end() {
        conclude()
      },

      dismissReport() {
        set({ report: null, found: null })
      },

      takeOffer() {
        const { report } = get()
        if (report === null || report.offer === null) return
        const level = report.level + (report.offer === 'up' ? 1 : -1)
        get().choose({ level })
        set({ report: { ...report, offer: null } })
      },

      onHeldChange(next) {
        const time = now()
        const pressed = [...next].filter((note) => !held.has(note))
        const wasUp = held.size === 0
        held = next
        spent = new Set([...spent].filter((note) => next.has(note)))
        const { session } = get()
        if (session === null) return
        if (session.graded !== null) {
          if (pressed.length > 0 && wasUp && rested(session, time)) {
            spent = new Set(pressed)
            spentAt = time
            get().next()
          } else {
            const up = next.size === 0 ? time : null
            // To a beat, a key too soon may be a late note, so the wait starts
            // over. At the player's own speed no note is left to come.
            restingSince = isBeat(session.follow) ? up : (restingSince ?? up)
            if (session.armed) set({ session: { ...session, armed: false } })
          }
          return
        }
        if (pressed.length > 0 && time - spentAt <= TOGETHER_MS) {
          spent = new Set([...spent, ...pressed])
          spentAt = time
        }
        const played = new Set([...next].filter((note) => !spent.has(note)))
        if (beat !== null) {
          const at = time - downbeatAt
          if (session.clock?.phase !== 'ready') {
            set({ session: { ...session, follow: beat.onHeld(played, at) } })
          } else if (pressed.some((note) => played.has(note))) {
            // The key that starts the count is no note of the page.
            beat.onHeld(played, -Infinity)
            countIn(session)
          }
          return
        }
        if (follower === null) return
        followed(session, follower.onHeld(played, time))
      },

      tick() {
        const { session, tempo } = get()
        if (session === null) return
        if (session.graded !== null) {
          if (!session.armed && held.size === 0 && rested(session, now())) {
            set({ session: { ...session, armed: true } })
          }
          return
        }
        if (follower instanceof ReadOnFollower) {
          followed(session, follower.onTime(now()))
        }
        if (beat === null) return
        const { clock, page } = session
        if (clock === null || clock.phase === 'ready') return
        const at = now()
        if (at - tickedAt > CLOCK_GAP_MS) {
          // The page counts in again.
          place(page, session)
          return
        }
        tickedAt = at
        const beats = barTicks(page.score.time) / beatTicks(page.score.time)
        const index = Math.floor(((at - downbeatAt) * tempo) / 60_000)
        const onBeat = index > clicked
        const lastBeat = page.score.bars.length * beats
        if (onBeat) {
          clicked = index
          if (index < lastBeat) click(index % beats === 0)
        }
        const follow = beat.onTime(at - downbeatAt)
        if (follow.done) {
          finishPage(session, follow, beatResult(page.score, beat.results))
          return
        }
        const was = session.follow
        const moved =
          !isBeat(was) ||
          was.entered !== follow.entered ||
          was.missed.size !== follow.missed.size
        if (!onBeat && !moved) return
        set({
          session: {
            ...session,
            follow,
            clock:
              index < 0
                ? { phase: 'counting', count: index + beats + 1 }
                : { phase: 'playing', count: 0 },
          },
        })
      },

      listen() {
        const { session } = get()
        if (session?.graded) play(scoreSound(session.page.score))
      },

      adoptSaved() {
        set(choicesOf(saved.record))
      },
    }
  })
}

export const readingStore = createReadingStore()

appStorage.onAdopt(() => readingStore.getState().adoptSaved())

export function useReading<T>(selector: (state: ReadingStoreState) => T): T {
  return useStore(readingStore, selector)
}
