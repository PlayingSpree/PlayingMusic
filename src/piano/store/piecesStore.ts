// The player's pieces, and the one open on the Stage (PIANO.md §6.9). A store of
// its own beside practiceStore, as Reading's is: a piece has no preset, prompt
// or combo. Practice minutes stay there, since they count any playing (§7.6).

import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import type { FileStore } from '../../shared/fileStore'
import { sharedAudioContext } from '../../shared/audio/context'
import { playNotes, silenceNotes } from '../../shared/audio/playNotes'
import type { PlayedNote } from '../../shared/audio/notePlayer'
import type { FollowState } from '../practice/follow'
import {
  keyRange,
  needsKeyboardSize,
  PieceFollower,
  pieceSound,
  pieceSpots,
  readScoreFile,
  type KeyboardSize,
  type KeyRange,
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

export interface PieceSession {
  spots: readonly PieceSpot[]
  range: KeyRange
  follow: FollowState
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
  // Null while something is asked.
  session: PieceSession | null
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
  // Back to the first note.
  restart(): void
  // Plays the piece as written, or stops doing so.
  listen(): void
  onHeldChange(held: ReadonlySet<number>): void
  // Another window saved something (DESIGN.md §4).
  adoptSaved(): void
}

export interface PiecesStoreDeps {
  saved?: Pick<PiecesStorage, 'state' | 'update'>
  files?: FileStore
  now?: () => number
  today?: () => number
  play?: (notes: readonly PlayedNote[]) => void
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
  silence = silenceNotes,
  whenAudible = (start) => sharedAudioContext.whenRunning(start),
}: PiecesStoreDeps = {}) {
  let held: ReadonlySet<number> = new Set()
  let follower: PieceFollower | null = null
  let listeningEnds: ReturnType<typeof setTimeout> | undefined
  let listens = 0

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
      if (get().listening) set({ listening: false })
    }

    // The band to the first note, once everything it depends on is known.
    const begin = () => {
      quiet()
      follower = null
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
      const spots = pieceSpots(notes, range)
      follower = new PieceFollower(spots, held)
      patchOpen({
        asks: null,
        session: { spots, range, follow: follower.state },
      })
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
          session: null,
        }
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
        follower = null
        set({ open: null })
      },

      drawn(written) {
        patchOpen({ written })
        begin()
      },

      undrawable() {
        patchOpen({ problem: 'unreadable' })
      },

      pickPart(part) {
        const { open } = get()
        if (open === null) return
        change(open.id, { part })
        patchOpen({ part })
        begin()
      },

      pickKeyboard(keyboard) {
        saved.update((state) => ({ ...state, keyboard }))
        set(list())
        if (get().open?.asks === 'keyboard') begin()
      },

      restart: begin,

      listen() {
        const { open, listening } = get()
        quiet()
        if (listening || open === null || open.written === null) return
        const sound = pieceSound(partNotes(open), open.written.bars)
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
        const pressed = [...next].some((key) => !held.has(key))
        held = next
        const { open, listening } = get()
        if (listening && pressed) quiet()
        const session = open?.session
        if (!session || follower === null) return
        const before = session.follow
        const follow = follower.onHeld(next, now())
        if (follow === before) return
        patchOpen({ session: { ...session, follow } })
        const finished = session.spots[before.position]
        if (
          follow.position > before.position &&
          finished !== undefined &&
          finished.app.length > 0
        ) {
          play(pieceSound(finished.app, open?.written?.bars ?? [], finished.at))
        }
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

export const piecesStore = createPiecesStore()

piecesStorage.onAdopt(() => piecesStore.getState().adoptSaved())

export function usePieces<T>(selector: (state: PiecesStoreState) => T): T {
  return useStore(piecesStore, selector)
}
