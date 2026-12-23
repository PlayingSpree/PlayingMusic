// The player's pieces, and the one open on the Stage (PIANO.md §6.9). A store of
// its own beside practiceStore, as Reading's is: a piece has no preset, prompt
// or combo. Practice minutes stay there, since they count any playing (§7.6).

import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import type { FileStore } from '../../shared/fileStore'
import { sharedAudioContext } from '../../shared/audio/context'
import { playNotes, silenceNotes } from '../../shared/audio/playNotes'
import type { PlayedNote } from '../../shared/audio/notePlayer'
import { isBeat, READY, type BeatClock, type BeatState } from '../practice/beat'
import { TOGETHER_MS, type FollowState } from '../practice/follow'
import {
  afterPass,
  appPart,
  atSpeed,
  barPasses,
  beatPasses,
  CLEAN_PASSES,
  hasSlips,
  inBars,
  keyRange,
  leadIn,
  needsKeyboardSize,
  NEW_PIECE,
  PieceFollower,
  pieceSound,
  pieceSpots,
  playerSpeed,
  readScoreFile,
  spotKeys,
  timeCountIn,
  timePiece,
  worstBars,
  type BarMark,
  type BarRange,
  type Choices,
  type Hands,
  type KeyboardSize,
  type KeyRange,
  type Pace,
  type PieceSpot,
  type ScoreContent,
  type WrittenNote,
  type WrittenPiece,
} from '../practice/pieces'
import {
  newPieceId,
  pieceFiles,
  pieceNamed,
  piecesInOrder,
  piecesStorage,
  replacedPiece,
  type Piece,
  type PiecesStorage,
} from '../storage'
import { BeatPass, beatSound, type BeatSound } from './beatPass'
import { midiStore } from './midiStore'

// The breath before a loop starts over, and before the map comes up. A key of
// the loop's first notes ends it early. In time a loop counts in instead.
export const LOOP_PAUSE_MS = 1000

// One pass through the bars being practiced.
export interface PieceSession {
  spots: readonly PieceSpot[]
  range: KeyRange
  hands: Hands
  bars: BarRange
  keys: readonly number[] // every key the piece has, whatever is picked
  follow: FollowState | BeatState
  clock: BeatClock | null // null where the music waits
}

export interface OpenPiece {
  id: string
  name: string
  // Null while the file is being fetched.
  content: ScoreContent | null
  problem: 'missing' | 'unreadable' | null
  // Null until the score has been drawn.
  written: WrittenPiece | null
  // What the player still has to say before the first note.
  asks: 'part' | 'keyboard' | null
  part: number | null
  choices: Choices
  // What the map suggested and the player took, in place of the bars they picked
  // themselves. Never saved, so their own choice comes back.
  suggested: { bars: BarRange | null } | null
  // Null while something is asked.
  session: PieceSession | null
  // The bar map is up, with the bars to go on with; null is the whole piece.
  map: { next: BarRange | null } | null
}

export interface PiecesStoreState {
  pieces: readonly Piece[] // the last played first
  keyboard: KeyboardSize | null
  open: OpenPiece | null
  listening: boolean
  // Saves a file as a piece, in place of the one with its name if there is one.
  // Returns its id, or null when the browser wouldn't take it.
  add(
    name: string,
    bytes: Uint8Array<ArrayBuffer>,
    written: WrittenPiece,
  ): Promise<string | null>
  remove(id: string): Promise<void>
  openPiece(id: string): Promise<void>
  close(): void
  // The open piece's score is on the page, or can't be.
  drawn(written: WrittenPiece): void
  undrawable(): void
  pickPart(part: number): void
  pickKeyboard(size: KeyboardSize): void
  // From the bar being played.
  pickHands(hands: Hands): void
  pickPace(pace: Pace): void
  pickSpeed(speed: number): void
  // A loop, or null for the whole piece. Starts at its first bar.
  pickBars(bars: BarRange | null): void
  // Back to the first note of what the player picked, or of what they took from
  // the map.
  restart(): void
  // Stops playing for the bar map. False when nothing was played since the last
  // one, so there is nothing to show.
  end(): boolean
  // From the map: what it suggests, or the player's own choice again.
  playNext(): void
  playAgain(): void
  // Plays the bars being practiced as written, or stops doing so.
  listen(): void
  onHeldChange(held: ReadonlySet<number>): void
  // Moves the beat on. The Stage calls it every frame while there is one.
  tick(): void
  // Another window saved something (DESIGN.md §4).
  adoptSaved(): void
}

export interface PiecesStoreDeps {
  saved?: Pick<PiecesStorage, 'state' | 'update'>
  files?: FileStore
  now?: () => number
  today?: () => number
  play?: typeof playNotes
  // The metronome and the app's part, in time.
  beat?: BeatSound
  // Without a keyboard nobody is playing, so there is nothing to lead into.
  hasKeyboard?: () => boolean
  silence?: () => void
  // Calls back once there can be sound.
  whenAudible?: (start: () => void) => void
}

export function createPiecesStore({
  saved = piecesStorage,
  files = pieceFiles,
  now = () => performance.now(),
  today = () => Date.now(),
  play = playNotes,
  beat = beatSound,
  hasKeyboard = () => midiStore.getState().activeDeviceId !== null,
  silence = silenceNotes,
  whenAudible = (start) => sharedAudioContext.whenRunning(start),
}: PiecesStoreDeps = {}) {
  let held: ReadonlySet<number> = new Set()
  let follower: PieceFollower | null = null
  // In time, in its place.
  let pass: BeatPass | null = null
  let listeningEnds: ReturnType<typeof setTimeout> | undefined
  let listens = 0
  // Set between the last note of a pass and what follows it.
  let resting: ReturnType<typeof setTimeout> | undefined
  let appUntil = -Infinity // when the last note handed to the app starts
  let beganAt = 0 // the bar this pass began in
  // The marks when this pass began, and the bars of it without any notes.
  let marksBefore: readonly BarMark[] = []
  let restBars: readonly number[] = []
  let speed = 1
  let played = false // anything since the piece was opened, or the last map
  let handsUp = false // since the map came up
  let deafUntil = -Infinity

  return createStore<PiecesStoreState>()((set, get) => {
    const list = () => ({
      pieces: piecesInOrder(saved.state),
      keyboard: saved.state.keyboard,
    })

    const change = (id: string, patch: Partial<Piece>) => {
      saved.update((state) => ({
        ...state,
        pieces: state.pieces.map((piece) =>
          piece.id === id ? { ...piece, ...patch } : piece,
        ),
      }))
      set(list())
    }

    const patchOpen = (patch: Partial<OpenPiece>) => {
      const { open } = get()
      if (open !== null) set({ open: { ...open, ...patch } })
    }

    const quiet = () => {
      clearTimeout(listeningEnds)
      listens++
      silence()
      beat.cancel()
      if (get().listening) set({ listening: false })
    }

    // The app's part, under the player's.
    const accompany = (notes: readonly PlayedNote[]) => {
      play(notes, { along: true })
      appUntil = now() + Math.max(0, ...notes.map(({ atMs }) => atMs))
    }

    const marks = (id: string): readonly BarMark[] =>
      saved.state.pieces.find((piece) => piece.id === id)?.marks ?? []

    const stopResting = () => {
      clearTimeout(resting)
      resting = undefined
    }

    // The band to the first note of a pass, once everything it depends on is
    // known. `from` is a bar to start at other than the first, and `after` how
    // long until the app leads in; null when the player is already playing.
    // In time it stands ready for a key, or goes on from the pass `before`.
    const begin = ({
      from = 0,
      after = LOOP_PAUSE_MS,
      before,
    }: { from?: number; after?: number | null; before?: BeatPass } = {}) => {
      stopResting()
      follower = null
      pass = null
      const { open, keyboard } = get()
      if (open === null || open.written === null) return
      if (open.part === null) {
        patchOpen({ asks: 'part', session: null })
        return
      }
      const notes = partNotes(open)
      if (keyboard === null && needsKeyboardSize(notes)) {
        patchOpen({ asks: 'keyboard', session: null })
        return
      }
      const range = keyRange(keyboard)
      const hands = handsOf(open)
      const bars = barsOf(open)
      const within = (first: number) => {
        const part = notes.filter(
          ({ bar }) => bar >= first && inBars(bar, bars),
        )
        return { first, part, spots: pieceSpots(part, range, hands) }
      }
      const rest = within(Math.max(from, bars.from))
      const { first, part, spots } =
        rest.spots.length > 0 ? rest : within(bars.from)

      beganAt = first
      const both = pieceSpots(notes, range)
      const withNotes = new Set(both.map(({ bar }) => bar))
      restBars = open.written.bars.flatMap((_, bar) =>
        bar >= first && inBars(bar, bars) && !withNotes.has(bar) ? [bar] : [],
      )
      marksBefore = marks(open.id)
      const { pace, speed: percent } = open.choices
      const written = open.written.bars
      let follow: FollowState | BeatState
      if (pace === 'time') {
        const timed = timePiece({
          spots,
          app: appPart(part, range, hands),
          bars: written,
          range: { from: first, to: bars.to },
          speed: percent / 100,
        })
        const loop = (open.suggested ?? open.choices).bars
        const again = loop && timeCountIn(written, bars.from, percent / 100)
        pass = new BeatPass(timed, again ?? [], beat, held)
        if (before !== undefined) pass.start(before)
        follow = pass.state
      } else {
        follower = new PieceFollower(spots, held)
        follow = follower.state
      }
      patchOpen({
        asks: null,
        map: null,
        session: {
          spots,
          range,
          hands,
          bars,
          keys: [...new Set(both.flatMap(spotKeys))],
          follow,
          clock: pass === null ? null : pass.running ? counting(pass) : READY,
        },
      })
      if (pass !== null) return
      const lead = leadIn(part, range, hands)
      if (after !== null && lead.length > 0 && hasKeyboard()) {
        const at = written[first]?.at ?? 0
        accompany(atSpeed(pieceSound(lead, written, at), speed, after))
      }
    }

    const startOver = (from?: number) => {
      quiet()
      begin({ from })
    }

    const barPlaying = () => {
      const session = get().open?.session
      if (!session) return
      const { follow, spots } = session
      const { position } = follow
      // Before the first note the band is on it already, past any bars the hand
      // rests in.
      const reached = isBeat(follow) ? follow.entered >= 0 : position > 0
      return reached ? spots[position]?.bar : beganAt
    }

    const startCount = () => {
      const session = get().open?.session
      if (!session || pass === null || session.spots.length === 0) return
      pass.start()
      patchOpen({ session: { ...session, clock: counting(pass) } })
    }

    const mark = (
      session: PieceSession,
      follow: FollowState | BeatState,
      over = false,
    ) => {
      const { open } = get()
      if (open === null) return
      const passes = !isBeat(follow)
        ? barPasses(session.spots, follow, restBars)
        : beatPasses(session.spots, follow, {
            wrong: pass?.wrongAt ?? (() => false),
            lastPlayed: pass?.lastPlayed ?? -1,
            over,
            resting: restBars,
          })
      const now = afterPass(marksBefore, passes)
      const touched = new Set(passes.map(({ bar }) => bar))
      // Another window may have marked others.
      const others = marks(open.id).filter(({ bar }) => !touched.has(bar))
      const next = [
        ...others,
        ...now.filter(({ bar }) => touched.has(bar)),
      ].toSorted((a, b) => a.bar - b.bar)
      if (JSON.stringify(next) !== JSON.stringify(marks(open.id))) {
        change(open.id, { marks: next })
      }
    }

    const showMap = () => {
      quiet()
      stopResting()
      follower = null
      pass = null
      played = false
      handsUp = held.size === 0
      const { open } = get()
      if (open === null || open.session === null) return
      const { range, hands } = open.session
      const bars = new Set(
        pieceSpots(partNotes(open), range, hands).map(({ bar }) => bar),
      )
      patchOpen({
        map: { next: worstBars(marks(open.id), (bar) => bars.has(bar)) },
      })
    }

    // Whether the map follows this pass, not another one. A loop the player
    // picked is theirs to stop; a suggested one is over with its marks.
    const mapNext = (open: OpenPiece, now = marks(open.id)) => {
      const loop = (open.suggested ?? open.choices).bars
      if (loop === null || open.session === null) return true
      const bars = new Set(passSpots(open, open.session).map(({ bar }) => bar))
      return (
        open.suggested !== null && !hasSlips(now, loop, (bar) => bars.has(bar))
      )
    }

    // The last note is played: around again, or the map.
    const passOver = (soundsFor: number) => {
      stopResting()
      resting = setTimeout(() => {
        const { open } = get()
        if (open === null) return
        if (mapNext(open)) showMap()
        else begin({ after: 0 })
      }, soundsFor + LOOP_PAUSE_MS)
    }

    // In time a loop's next count-in is on its way before the last note is
    // judged. It isn't when that note could still make this the last pass.
    const goesOn = () => {
      const { open } = get()
      if (!open?.session || pass?.touched !== true) return false
      const atBest = marks(open.id).map((mark) => {
        const before = marksBefore.find(({ bar }) => bar === mark.bar)
        const nearly =
          before?.slips === mark.slips && before.clean >= CLEAN_PASSES - 1
        return nearly ? { ...mark, slips: 0 } : mark
      })
      return !mapNext(open, atBest)
    }

    // The last bar is over, in time.
    const beatOver = (session: PieceSession, follow: BeatState) => {
      mark(session, follow, true)
      // Nobody is playing: a loop would click on for hours.
      if (pass?.touched !== true) {
        startOver()
        return
      }
      const { open } = get()
      if (open === null) return
      if (mapNext(open)) passOver(0)
      else begin({ before: pass })
    }

    const pick = (choices: Partial<Choices>) => {
      const { open } = get()
      if (open === null) return
      const next = { ...open.choices, ...choices }
      patchOpen({ choices: next })
      change(open.id, { choices: next })
    }

    return {
      ...list(),
      open: null,
      listening: false,

      async add(name, bytes, { bars, parts }) {
        const id = pieceNamed(saved.state, name)?.id ?? newPieceId()
        try {
          await files.put(new Map([[id, bytes]]))
        } catch {
          return null
        }
        const found = { bars: bars.length, parts: parts.length }
        saved.update((state) => {
          const before = state.pieces.find((piece) => piece.id === id)
          const piece: Piece =
            before === undefined
              ? { id, name, ...found, part: null, openedAt: today() }
              : replacedPiece(before, found)
          return {
            ...state,
            pieces: [...state.pieces.filter((p) => p.id !== id), piece],
          }
        })
        set(list())
        return id
      },

      async remove(id) {
        saved.update((state) => ({
          ...state,
          pieces: state.pieces.filter((piece) => piece.id !== id),
        }))
        set(list())
        try {
          await files.remove([id])
        } catch {
          // It costs space, nothing else.
        }
      },

      async openPiece(id) {
        const piece = saved.state.pieces.find((p) => p.id === id)
        if (piece === undefined) return
        const open: OpenPiece = {
          id,
          name: piece.name,
          content: null,
          problem: null,
          written: null,
          asks: null,
          part: piece.parts > 1 ? piece.part : 0,
          choices: piece.choices ?? NEW_PIECE,
          suggested: null,
          session: null,
          map: null,
        }
        speed = 1
        played = false
        deafUntil = -Infinity
        set({ open })
        change(id, { openedAt: today() })
        const bytes = await files.get(id).catch(() => null)
        // Closed meanwhile, or another one opened.
        if (get().open !== open) return
        if (bytes === null) {
          patchOpen({ problem: 'missing' })
          return
        }
        const content = readScoreFile(bytes)
        patchOpen(content === null ? { problem: 'unreadable' } : { content })
      },

      close() {
        quiet()
        stopResting()
        follower = null
        pass = null
        set({ open: null })
      },

      drawn(written) {
        patchOpen({ written })
        startOver()
      },

      undrawable() {
        patchOpen({ problem: 'unreadable' })
      },

      pickPart(part) {
        const { open } = get()
        if (open === null) return
        change(open.id, { part })
        patchOpen({ part })
        startOver()
      },

      pickKeyboard(keyboard) {
        saved.update((state) => ({ ...state, keyboard }))
        set(list())
        if (get().open?.asks === 'keyboard') startOver()
      },

      pickHands(hands) {
        const at = barPlaying()
        pick({ hands })
        startOver(at)
      },

      pickPace(pace) {
        const at = barPlaying()
        pick({ pace })
        startOver(at)
      },

      pickSpeed(speed) {
        const at = barPlaying()
        pick({ speed })
        startOver(at)
      },

      pickBars(bars) {
        patchOpen({ suggested: null })
        pick({ bars })
        startOver()
      },

      restart: () => startOver(),

      end() {
        if (!played || !get().open?.session) return false
        showMap()
        return true
      },

      playNext() {
        const { open } = get()
        if (!open?.map) return
        patchOpen({ suggested: { bars: open.map.next } })
        startOver()
      },

      playAgain() {
        patchOpen({ suggested: null })
        startOver()
      },

      listen() {
        const { open, listening } = get()
        quiet()
        if (listening || open === null || open.written === null) return
        // Between two passes: the next one waits under the music, and a beat
        // stands still for it.
        if (resting !== undefined || pass?.running) {
          begin({ from: resting === undefined ? barPlaying() : undefined })
          silence()
        }
        const bars = barsOf(open)
        const sound = pieceSound(
          partNotes(open).filter(({ bar }) => inBars(bar, bars)),
          open.written.bars,
          open.written.bars[bars.from]?.at,
        )
        set({ listening: true })
        // On an iPhone this tap may be the first that lets sound out, and notes
        // played before that has happened are dropped.
        const listen = listens
        whenAudible(() => {
          if (listen !== listens) return
          play(sound)
          listeningEnds = setTimeout(
            quiet,
            Math.max(0, ...sound.map((n) => n.atMs + n.durationMs)) + 300,
          )
        })
      },

      onHeldChange(next) {
        const before = held
        const pressed = [...next].filter((key) => !before.has(key))
        held = next
        if (get().listening && pressed.length > 0) quiet()
        const { open } = get()
        if (!open) return
        const at = now()

        if (open.map !== null) {
          // Any key, but not one still down from the playing before.
          if (next.size === 0) handsUp = true
          else if (handsUp && pressed.length > 0) {
            get().playNext()
            if (pass === null) deafUntil = at + TOGETHER_MS
            else startCount()
          }
          return
        }
        if (pass !== null) {
          const { session } = open
          if (session === null || resting !== undefined) return
          if (!pass.running) {
            // The key that starts the count is no note of the piece.
            pass.hold(next)
            if (pressed.length > 0) startCount()
            return
          }
          const follow = pass.onHeld(next)
          if (follow === null) startOver(barPlaying())
          if (follow === null || pressed.length === 0) return
          played ||= pass.touched
          patchOpen({ session: { ...session, follow } })
          mark(session, follow)
          return
        }
        if (at < deafUntil && pressed.length > 0 && open.session !== null) {
          // The rest of the chord that started this. It is no first note either.
          follower = new PieceFollower(open.session.spots, next)
          patchOpen({ session: { ...open.session, follow: follower.state } })
          return
        }
        if (resting !== undefined) {
          // Straight on into the next pass, for who doesn't need the breath.
          // Not this one's first spot: it may have begun at a later bar.
          const first = open.session
            ? passSpots(open, open.session)[0]
            : undefined
          const again =
            first !== undefined &&
            pressed.some((key) => spotKeys(first).includes(key)) &&
            !mapNext(open)
          if (again) {
            held = before
            accompany([])
            begin({ after: null })
            held = next
          }
        }

        const session = get().open?.session
        if (!session || follower === null) return
        const was = session.follow
        if (isBeat(was)) return
        const follow = follower.onHeld(next, at)
        if (follow === was) return
        played = true
        patchOpen({ session: { ...session, follow } })
        mark(session, follow)
        if (follow.position === was.position) return
        const bars = open.written?.bars ?? []
        speed = playerSpeed(session.spots, follow, bars, speed)
        const finished = session.spots[was.position]
        const sound = atSpeed(
          pieceSound(finished?.app ?? [], bars, finished?.at),
          speed,
        )
        // With none here, what is still to come is behind the player by now.
        if (sound.length > 0 || at < appUntil) accompany(sound)
        if (follow.done) {
          passOver(Math.max(0, ...sound.map(({ atMs }) => atMs)))
        }
      },

      tick() {
        const session = get().open?.session
        if (!session || !pass?.running || resting !== undefined) return
        const moment = hasKeyboard() ? pass.tick(goesOn) : null
        if (moment === null) {
          startOver(barPlaying())
          return
        }
        const { follow, count, over } = moment
        const was = session.follow
        const moved =
          !isBeat(was) ||
          was.entered !== follow.entered ||
          was.missed.size !== follow.missed.size
        if (moved || count !== session.clock?.count) {
          const clock: BeatClock = {
            phase: count > 0 ? 'counting' : 'playing',
            count,
          }
          patchOpen({ session: { ...session, follow, clock } })
        }
        if (moved) mark(session, follow)
        if (over) beatOver(session, follow)
      },

      adoptSaved() {
        set(list())
      },
    }
  })
}

// The notes of the instrument being played; of all of them before it is picked.
function partNotes({ written, part }: OpenPiece): readonly WrittenNote[] {
  const notes = written?.notes ?? []
  return part === null ? notes : notes.filter((note) => note.part === part)
}

// What the player has to play in the bars being practiced.
const passSpots = (open: OpenPiece, { range, hands, bars }: PieceSession) =>
  pieceSpots(
    partNotes(open).filter(({ bar }) => inBars(bar, bars)),
    range,
    hands,
  )

const counting = ({ timed }: BeatPass): BeatClock => ({
  phase: 'counting',
  count: timed.countIn[0]?.count ?? 1,
})

// The bars being practiced.
export function barsOf({ written, choices, suggested }: OpenPiece): BarRange {
  const last = Math.max(0, (written?.bars.length ?? 0) - 1)
  return (suggested ?? choices).bars ?? { from: 0, to: last }
}

// On one staff there is no hand to leave out.
export const hasHands = ({ written, part }: OpenPiece): boolean =>
  (written?.parts[part ?? 0]?.staves ?? 0) > 1

const handsOf = (open: OpenPiece): Hands =>
  hasHands(open) ? open.choices.hands : NEW_PIECE.hands

export const piecesStore = createPiecesStore()

piecesStorage.onAdopt(() => piecesStore.getState().adoptSaved())

export function usePieces<T>(selector: (state: PiecesStoreState) => T): T {
  return useStore(piecesStore, selector)
}
