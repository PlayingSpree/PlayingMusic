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
  afterNotes,
  afterPass,
  appPart,
  atSpeed,
  barPasses,
  beatNotePasses,
  beatPasses,
  besideNote,
  canClimb,
  CLEAN_PASSES,
  climb,
  endOf,
  fingerNoteFor,
  fingerNotes,
  fitLoop,
  fromBar,
  hasSlips,
  holdsIn,
  inBars,
  inLoop,
  isCut,
  keepInPart,
  keepPlacesInPart,
  keyRange,
  leadIn,
  needsKeyboardSize,
  NEW_PIECE,
  notePasses,
  pageBar,
  PieceFollower,
  pieceSound,
  pieceSpots,
  playerSpeed,
  playOut,
  readScoreFile,
  spotKeys,
  stalledBar,
  startOf,
  timePiece,
  withFinger,
  worstBars,
  writtenPasses,
  type BarMark,
  type BarPass,
  type BarRange,
  type Choices,
  type Finger,
  type Hands,
  type Kept,
  type KeyboardSize,
  type KeyRange,
  type NotePass,
  type Pace,
  type PieceOption,
  type PieceSpot,
  type PlayedPiece,
  type ScoreContent,
  type TimedPiece,
  type TroubleNote,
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
// the loop's first notes ends it early. In time a loop counts in
// instead, or goes straight on.
export const LOOP_PAUSE_MS = 1000

// One pass through the bars being practiced.
export interface PieceSession {
  // What is played. Its bars, and so the spots', go by the order of playing where
  // the repeats are played out: pageBar has the written one.
  piece: PlayedPiece
  spots: readonly PieceSpot[]
  range: KeyRange
  hands: Hands
  bars: BarRange
  keys: readonly number[] // every key the piece has, whatever is picked
  follow: FollowState | BeatState
  clock: BeatClock | null // null where the music waits
  // What the count-in is for, where it isn't just the next pass.
  because: 'stalled' | 'climbed' | null
  // Clean passes in a row so far, of the CLEAN_PASSES that make this loop faster
  // or finish it; null where it doesn't climb.
  runs: number | null
  // How the pass before this one was played, there to look at while the next is
  // counted in.
  before: Pick<PieceSession, 'spots' | 'follow'> | null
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
  // The speed a loop has climbed to. Never saved either: it is that loop's, and
  // another one, or the whole piece, starts at the speed picked.
  climbed: number | null
  // Null while something is asked.
  session: PieceSession | null
  // The bar map is up, with the bars to go on with; null is the whole piece.
  map: { next: BarRange | null } | null
  // The note on the page whose finger number is being put in. Until that is null
  // again nothing played counts.
  ringed: WrittenNote | null
  // How many finger numbers a new file has kept, said until playing starts.
  // Null when it was all of them.
  kept: Kept | null
}

export interface PiecesStoreState {
  pieces: readonly Piece[] // the last played first
  keyboard: KeyboardSize | null
  open: OpenPiece | null
  listening: boolean
  // Saves a file as a piece, in place of the one with its name if there is one.
  // Returns its id, or null when the browser wouldn't take it. `before` is what
  // the file it replaces has, to find the notes with a finger number by.
  add(
    name: string,
    bytes: Uint8Array<ArrayBuffer>,
    written: WrittenPiece,
    before?: WrittenPiece | null,
  ): Promise<string | null>
  remove(id: string): Promise<void>
  // `worstFirst`, for the routine (§6.13), begins with what the map would
  // suggest: its worst bars, or the whole piece with none marked.
  openPiece(id: string, options?: { worstFirst?: boolean }): Promise<void>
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
  // At the same place on the page.
  pickRepeats(repeats: boolean): void
  // At once, without stopping anything.
  pickOption(option: PieceOption, on: boolean): void
  // A loop, or null for the whole piece. Starts at its first note.
  pickBars(bars: BarRange | null): void
  // Back to the first note of what the player picked, or of what they took from
  // the map.
  restart(): void
  // Goes to a note of the page to put its finger number in, or with null back to
  // playing.
  ringNote(note: WrittenNote | null): void
  // To the note after it in the same hand, or the one before.
  moveRing(by: -1 | 1): void
  // At the ringed note, then on to the next one. Null leaves it without any.
  putFinger(finger: Finger | null): void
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

// What a pass did before the music stopped for the player.
interface PassSoFar {
  bars: readonly BarPass[]
  notes: readonly NotePass[]
}
const NOTHING_YET: PassSoFar = { bars: [], notes: [] }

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
  let troubleBefore: readonly TroubleNote[] = []
  let restBars: readonly number[] = []
  // Those the player has more to play in than the loop has of them.
  let cutBars: ReadonlySet<number> = new Set()
  // What this pass did before the music stopped for the player, once they have
  // played on.
  let carried = NOTHING_YET
  let cleanRuns = 0 // clean passes in a row through a whole loop at this speed
  let wholeLoop = false // this pass is one, from its first bar
  let speed = 1
  let played = false // anything since the piece was opened, or the last map
  let handsUp = false // since the map came up
  let deafUntil = -Infinity
  let endedUnderRing = false // the pass was over when a note was ringed
  const keptOf = new Map<string, Kept>() // by piece, until it is played
  let worstFirst = false // until the score is there to tell which those are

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

    const trouble = (id: string): readonly TroubleNote[] =>
      saved.state.pieces.find((piece) => piece.id === id)?.trouble ?? []

    const stopResting = () => {
      clearTimeout(resting)
      resting = undefined
    }

    // A pass from a bar on, in time. It `follows` another, or starts afresh.
    const timePass = (
      open: OpenPiece,
      piece: PlayedPiece,
      from: number,
      { countsIn, follows }: { countsIn: boolean; follows: boolean },
    ): TimedPiece => {
      const range = keyRange(get().keyboard)
      const hands = handsOf(open)
      const bars = playedBars(open, piece)
      const inPass = (first: number) =>
        piece.notes.filter((note) =>
          inLoop(note, fromBar(bars, first), piece.bars),
        )
      const spots = (first: number) => pieceSpots(inPass(first), range, hands)
      return timePiece({
        spots: spots(from),
        app: appPart(inPass(from), range, hands),
        bars: piece.bars,
        range: fromBar(bars, from),
        speed: speedOf(open) / 100,
        around: goesStraightOn(open)
          ? { from: bars.from, start: bars.start, spots: spots(bars.from) }
          : null,
        countsIn,
        follows,
      })
    }

    // The band to the first note of a pass, once everything it depends on is
    // known. `from` is a bar to start at other than the first, and `after` how
    // long until the app leads in; null when the player is already playing.
    // In time it stands ready for a key, or goes on from the pass `before`.
    const begin = ({
      from = 0,
      after = LOOP_PAUSE_MS,
      before,
      because = null,
      goesOnFrom,
    }: {
      from?: number
      after?: number | null
      before?: BeatPass
      because?: PieceSession['because']
      // The same pass, with this much of it done.
      goesOnFrom?: PassSoFar
    } = {}) => {
      const last = get().open?.session
      stopResting()
      endedUnderRing = false
      follower = null
      pass = null
      const { open, keyboard } = get()
      if (open === null || open.written === null) return
      if (open.part === null) {
        patchOpen({ asks: 'part', session: null })
        return
      }
      const piece = playedPiece(open)
      const { notes, bars: written } = piece
      if (keyboard === null && needsKeyboardSize(notes)) {
        patchOpen({ asks: 'keyboard', session: null })
        return
      }
      const range = keyRange(keyboard)
      const hands = handsOf(open)
      const bars = playedBars(open, piece)
      const within = (first: number) => {
        const loop = fromBar(bars, first)
        const part = notes.filter((note) => inLoop(note, loop, written))
        return { first, part, spots: pieceSpots(part, range, hands) }
      }
      const rest = within(Math.max(from, bars.from))
      const { first, part, spots } =
        rest.spots.length > 0 ? rest : within(bars.from)

      beganAt = first
      const both = pieceSpots(notes, range)
      const withNotes = new Set(both.map(({ bar }) => bar))
      wholeLoop = first === bars.from
      restBars = written.flatMap((_, bar) =>
        bar >= first && inBars(bar, bars) && !withNotes.has(bar) ? [bar] : [],
      )
      cutBars = new Set(
        isCut(bars)
          ? pieceSpots(notes, range, hands)
              .filter((spot) => !inLoop(spot, bars, written))
              .map(({ bar }) => bar)
          : [],
      )
      if (goesOnFrom === undefined) {
        marksBefore = marks(open.id)
        troubleBefore = trouble(open.id)
      }
      carried = goesOnFrom ?? NOTHING_YET
      const { pace } = open.choices
      let follow: FollowState | BeatState
      if (pace === 'time') {
        // As the pass before has it, where that has begun to set its sound. A
        // new speed has to be heard first.
        const countsIn = before?.next
          ? before.next.countsIn
          : before === undefined || because !== null || !goesStraightOn(open)
        const follows = before !== undefined
        const timed = timePass(open, piece, first, { countsIn, follows })
        pass = new BeatPass(timed, beat, held, before)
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
          piece,
          spots,
          range,
          hands,
          bars: barsOf(open),
          keys: [...new Set(both.flatMap(spotKeys))],
          follow,
          clock: pass === null ? null : pass.running ? begun(pass) : READY,
          because,
          runs: climbing(open, cleanRuns) ? cleanRuns : null,
          before:
            before && last ? { spots: last.spots, follow: last.follow } : null,
        },
      })
      if (pass !== null) return
      const lead = leadIn(part, range, hands)
      const waits = after !== null && open.ringed === null
      if (waits && lead.length > 0 && hasKeyboard()) {
        const at = startOf(written, fromBar(bars, first))
        accompany(atSpeed(pieceSound(lead, written, at), speed, after))
      }
    }

    const startOver = (from?: number) => {
      quiet()
      cleanRuns = 0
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

    const forgetKept = () => {
      const { open } = get()
      if (open === null || open.kept === null) return
      keptOf.delete(open.id)
      patchOpen({ kept: null })
    }

    const startCount = () => {
      const session = get().open?.session
      if (!session || pass === null || session.spots.length === 0) return
      pass.start()
      patchOpen({ session: { ...session, clock: begun(pass) } })
    }

    const playing = () => ({
      wrong: pass?.wrongAt ?? (() => false),
      lastPlayed: pass?.lastPlayed ?? -1,
      partBars: pass?.timed.partBars,
    })
    const wrongKeys = (spot: number) => pass?.wrongKeys(spot) ?? []

    const mark = (
      session: PieceSession,
      follow: FollowState | BeatState,
      over = false,
    ) => {
      const { open } = get()
      if (open === null) return
      const here = !isBeat(follow)
        ? barPasses(session.spots, follow, restBars)
        : [
            ...(pass?.touched ? carried.bars : []),
            ...beatPasses(session.spots, follow, {
              ...playing(),
              over,
              resting: restBars,
            }),
          ]
      // A bar the loop has only a part of can be slipped on, but isn't played.
      const passes = writtenPasses(here, session.piece).map((each) =>
        cutBars.has(each.bar) ? { ...each, through: false } : each,
      )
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

      const played = !isBeat(follow)
        ? notePasses(session.spots, follow)
        : [
            ...(pass?.touched ? carried.notes : []),
            ...beatNotePasses(
              session.spots,
              follow,
              { ...playing(), over },
              wrongKeys,
            ),
          ]
      const was = trouble(open.id)
      const all = open.written?.bars ?? []
      const notes = afterNotes(troubleBefore, played, all, was)
      if (JSON.stringify(notes) !== JSON.stringify(was)) {
        change(open.id, { trouble: notes.length > 0 ? notes : undefined })
      }
    }

    // The bars to go on with, of those the hands in play have notes in.
    const toGoOnWith = (open: OpenPiece): BarRange | null => {
      const range = keyRange(get().keyboard)
      const bars = new Set(
        pieceSpots(partNotes(open), range, handsOf(open)).map(({ bar }) => bar),
      )
      return worstBars(marks(open.id), (bar) => bars.has(bar))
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
      patchOpen({ map: { next: toGoOnWith(open) }, ringed: null })
    }

    // Whether the map follows this pass, not another one. A loop the player
    // picked is theirs to stop; a suggested one is over with its marks, and where
    // it climbs, once it has been clean at full speed. `runs` are its clean passes
    // in a row.
    const mapNext = (
      open: OpenPiece,
      now = marks(open.id),
      runs = cleanRuns,
    ) => {
      const loop = (open.suggested ?? open.choices).bars
      if (loop === null || open.session === null) return true
      const bars = new Set(passSpots(open, open.session).map(({ bar }) => bar))
      return (
        open.suggested !== null &&
        !climbing(open, runs) &&
        !hasSlips(now, loop, (bar) => bars.has(bar))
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

    const isClean = ({ spots }: PieceSession, follow: BeatState) =>
      follow.missed.size === 0 && !spots.some((_, i) => playing().wrong(i))

    // In time a loop's next pass, whose first sounds are on their way before the
    // last note is judged. They aren't when that note could still make this the last
    // pass, or the next one faster.
    const passAfter = (): TimedPiece | null => {
      const { open } = get()
      if (!open?.session || pass?.touched !== true) return null
      const atBest = marks(open.id).map((mark) => {
        const before = marksBefore.find(({ bar }) => bar === mark.bar)
        const nearly =
          before?.slips === mark.slips && before.clean >= CLEAN_PASSES - 1
        return nearly ? { ...mark, slips: 0 } : mark
      })
      const { session } = open
      const { follow } = session
      const runs =
        wholeLoop && isBeat(follow) && isClean(session, follow)
          ? cleanRuns + 1
          : 0
      if (climbsAfter(open, runs) || mapNext(open, atBest, runs)) return null
      const { piece, bars } = session
      const countsIn = !goesStraightOn(open)
      return timePass(open, piece, bars.from, { countsIn, follows: true })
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
      cleanRuns = wholeLoop && isClean(session, follow) ? cleanRuns + 1 : 0
      if (mapNext(open)) {
        passOver(0)
        return
      }
      const faster = climbsAfter(open, cleanRuns)
      if (faster) {
        patchOpen({ climbed: climb(speedOf(open)) })
        cleanRuns = 0
      }
      begin({ before: pass, because: faster ? 'climbed' : null })
    }

    // The player has stopped in this bar, so the music does, and counts back in
    // from it. Once: who isn't there for that either has to press a key.
    const stall = (session: PieceSession, follow: BeatState, bar: number) => {
      const countedIn = pass === null || pass.timed.countsIn
      if (pass?.touched !== true && countedIn) {
        // From the pickup ahead of that bar, if there is one.
        startOver(session.spots[0]?.bar)
        return
      }
      // Up to there they went on, so what they missed on the way counts.
      const until = session.spots.findIndex((spot) => spot.bar === bar) - 1
      const sofar = { ...playing(), lastPlayed: until, over: false }
      const bars = beatPasses(session.spots, follow, {
        ...sofar,
        resting: restBars,
      })
      const notes = beatNotePasses(session.spots, follow, sofar, wrongKeys)
      const goesOnFrom = {
        bars: [...carried.bars, ...bars],
        notes: [...carried.notes, ...notes],
      }
      quiet()
      cleanRuns = 0
      begin({ from: bar, because: 'stalled', goesOnFrom })
      startCount()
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

      async add(name, bytes, written, old = null) {
        const { bars, parts } = written
        const id = pieceNamed(saved.state, name)?.id ?? newPieceId()
        try {
          await files.put(new Map([[id, bytes]]))
        } catch {
          return null
        }
        const found = { bars: bars.length, parts: parts.length }
        saved.update((state) => {
          const before = state.pieces.find((piece) => piece.id === id)
          let piece: Piece
          if (before === undefined) {
            piece = { id, name, ...found, part: null, openedAt: today() }
          } else {
            piece = replacedPiece(before, found)
            const from = { written: old, part: before.part }
            const to = { written, part: piece.part }
            const { fingers, kept, of } = keepInPart(
              before.fingers ?? [],
              from,
              to,
            )
            const notes = keepPlacesInPart(before.trouble ?? [], from, to)
            piece = {
              ...piece,
              fingers: fingers.length > 0 ? fingers : undefined,
              trouble: notes.length > 0 ? notes : undefined,
            }
            keptOf.delete(id)
            if (kept < of) keptOf.set(id, { kept, of })
          }
          return {
            ...state,
            pieces: [...state.pieces.filter((p) => p.id !== id), piece],
          }
        })
        set(list())
        return id
      },

      async remove(id) {
        keptOf.delete(id)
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

      async openPiece(id, options) {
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
          climbed: null,
          session: null,
          map: null,
          ringed: null,
          kept: keptOf.get(id) ?? null,
        }
        speed = 1
        played = false
        deafUntil = -Infinity
        worstFirst = options?.worstFirst === true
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
        const { open } = get()
        if (worstFirst && open !== null) {
          patchOpen({ suggested: { bars: toGoOnWith(open) } })
        }
        worstFirst = false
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
        patchOpen({ climbed: null })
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
        patchOpen({ climbed: null })
        pick({ speed })
        startOver(at)
      },

      pickRepeats(repeats) {
        const { open } = get()
        const at = barPlaying()
        const page =
          at === undefined || !open?.session
            ? 0
            : pageBar(open.session.piece, at)
        pick({ repeats })
        const order = repeats ? open?.written?.order : undefined
        startOver(order ? order.indexOf(page) : page)
      },

      pickOption(option, on) {
        pick({ [option]: on })
        const { open } = get()
        if (option !== 'straightOn' || pass === null || !open?.session) return
        const { countIn, countsIn, leadMs } = pass.timed
        const as = { countsIn, follows: false }
        const timed = timePass(open, open.session.piece, beganAt, as)
        // How it began is over.
        pass.retime({ ...timed, countIn, leadMs })
      },

      pickBars(bars) {
        patchOpen({ suggested: null, climbed: null })
        pick({ bars })
        startOver()
      },

      restart: () => startOver(),

      ringNote(note) {
        const { open } = get()
        if (!open?.written || open.map !== null) return
        if (note === null) {
          if (open.ringed === null) return
          patchOpen({ ringed: null })
          // On to what follows the pass that was over.
          if (endedUnderRing) passOver(0)
          endedUnderRing = false
          return
        }
        const ringed = fingerNoteFor(fingerNotes(partNotes(open)), note)
        if (ringed === null) return
        if (open.ringed === null) {
          if (resting !== undefined) {
            // The pass is over, and what follows it waits for Done.
            stopResting()
            endedUnderRing = true
            pass = null
          } else if (pass?.running) startOver(barPlaying())
          else if (get().listening) quiet()
        }
        patchOpen({ ringed })
      },

      moveRing(by) {
        const { open } = get()
        if (!open?.ringed) return
        const next = besideNote(fingerNotes(partNotes(open)), open.ringed, by)
        if (next !== null) patchOpen({ ringed: next })
      },

      putFinger(finger) {
        const { open } = get()
        if (!open?.ringed || open.written === null) return
        const { bars } = open.written
        const before = saved.state.pieces.find(({ id }) => id === open.id)
        const fingers = withFinger(
          before?.fingers ?? [],
          bars,
          open.ringed,
          finger,
        )
        change(open.id, { fingers: fingers.length > 0 ? fingers : undefined })
        // One taken away is mostly to be put right.
        if (finger !== null) get().moveRing(1)
      },

      end() {
        if (!played || !get().open?.session) return false
        showMap()
        return true
      },

      playNext() {
        const { open } = get()
        if (!open?.map) return
        patchOpen({ suggested: { bars: open.map.next }, climbed: null })
        startOver()
      },

      playAgain() {
        patchOpen({ suggested: null, climbed: null })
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
        const piece = playedPiece(open)
        const bars = playedBars(open, piece)
        const notes = piece.notes.filter((note) =>
          inLoop(note, bars, piece.bars),
        )
        const start = startOf(piece.bars, bars)
        const starts = notes.flatMap(({ kind, at }) =>
          kind === 'note' ? [at] : [],
        )
        const within = { start, end: endOf(piece.bars, bars) }
        const holds = holdsIn(piece.bars, within, starts)
        const sound = pieceSound(notes, piece.bars, start, holds)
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

        if (open.ringed !== null) {
          follower?.hold(next)
          pass?.ignore(next)
          return
        }
        if (pressed.length > 0) forgetKept()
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
          if (resting === undefined && pass.isOver) {
            // It is the next pass's, which the next frame would have begun.
            held = before
            get().tick()
            held = next
          }
          const session = get().open?.session
          if (!session || resting !== undefined) return
          if (!pass.running) {
            // The key that starts the count is no note of the piece.
            pass.ignore(next)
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
        const { bars } = session.piece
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
        const moment = hasKeyboard() ? pass.tick(passAfter) : null
        if (moment === null) {
          startOver(barPlaying())
          return
        }
        const { atMs, follow, count, over } = moment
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
        if (get().open?.choices.stallWaits) {
          const { spots } = session
          const { pressedAt, timed } = pass
          const keys = { ...playing(), pressedAt }
          const bar = stalledBar(spots, timed, follow, keys, atMs)
          if (bar !== null) {
            stall(session, follow, bar)
            return
          }
        }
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
    partNotes(open).filter((note) =>
      inLoop(note, bars, open.written?.bars ?? []),
    ),
    range,
    hands,
  )

// With its repeats played out, if the player wants that. A loop is only its bars.
function playedPiece(open: OpenPiece): PlayedPiece {
  const { written, choices, suggested } = open
  const notes = partNotes(open)
  const bars = written?.bars ?? []
  const loop = (suggested ?? choices).bars
  return choices.repeats && loop === null && written?.order
    ? playOut({ notes, bars }, written.order)
    : { notes, bars, order: null }
}

const playedBars = (open: OpenPiece, { order }: PlayedPiece): BarRange =>
  order === null ? barsOf(open) : { from: 0, to: order.length - 1 }

// Percent of the written tempo, in time.
export const speedOf = ({ choices, climbed }: OpenPiece): number =>
  climbed ?? choices.speed

const climbs = ({ choices, suggested }: OpenPiece): boolean =>
  choices.pace === 'time' &&
  choices.climbs &&
  (suggested ?? choices).bars !== null

// Whether there is still something to climb: a faster speed, or full speed clean.
const climbing = (open: OpenPiece, runs: number): boolean =>
  climbs(open) &&
  (canClimb(speedOf(open)) || (open.climbed !== null && runs < CLEAN_PASSES))

const climbsAfter = (open: OpenPiece, runs: number): boolean =>
  climbs(open) && canClimb(speedOf(open)) && runs >= CLEAN_PASSES

// Whether a loop goes around without a count-in.
const goesStraightOn = ({ choices, suggested }: OpenPiece): boolean =>
  choices.straightOn && (suggested ?? choices).bars !== null

const begun = ({ timed }: BeatPass): BeatClock => {
  const [first] = timed.countIn
  return first
    ? { phase: 'counting', count: first.count }
    : { phase: 'playing', count: 0 }
}

// The bars being practiced.
export function barsOf({ written, choices, suggested }: OpenPiece): BarRange {
  const all = written?.bars ?? []
  const loop = (suggested ?? choices).bars
  if (loop === null) return { from: 0, to: Math.max(0, all.length - 1) }
  return written === null ? loop : fitLoop(loop, all)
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
