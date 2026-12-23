import { useEffect, useRef, useState } from 'react'
import { primeOnFirstGesture } from '../../shared/audio/context'
import { cx } from '../../shared/ui/cx'
import { Card, RaisedButton, SectionLabel } from '../../shared/ui/ui'
import { pieceName, type WrittenPiece } from '../practice/pieces'
import { pieceNamed, piecesStorage, type Piece } from '../storage'
import { piecesStore, usePieces } from '../store/piecesStore'
import { SmallBarMap } from './BarMap'
import { loadPieceSheet } from './loadPiece'
import { KeyboardSizes } from './PieceStage'
import { readPiece } from './readPiece'

interface Found {
  name: string
  bytes: Uint8Array<ArrayBuffer>
  written: WrittenPiece
}

const barCount = (bars: number) => `${bars} bar${bars === 1 ? '' : 's'}`

// Home's Pieces tab (PIANO.md §7.1): the piece played last with Continue, the
// others under it, and adding one, by button or by dropping its file anywhere
// on the page. No session sheet and no length: a piece is as long as it is.
export function PiecesHome({ onOpen }: { onOpen: (id: string) => void }) {
  const pieces = usePieces((s) => s.pieces)
  const input = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // A file with the name of a piece already here, until the player says.
  const [again, setAgain] = useState<Found | null>(null)

  // Nothing else on this tab may have asked for sound yet, and on an iPhone
  // Listen needs a tap ahead of it.
  useEffect(() => primeOnFirstGesture(), [])
  // Here before the first piece needs it.
  useEffect(() => {
    loadPieceSheet().catch(() => {})
  }, [])

  const save = async ({ name, bytes, written }: Found) => {
    setAgain(null)
    const id = await piecesStore.getState().add(name, bytes, written)
    if (id === null) {
      setNotice(
        `“${name}” couldn’t be saved: this browser’s storage is full or turned off.`,
      )
    } else {
      onOpen(id)
    }
  }

  const take = async (files: FileList | null | undefined) => {
    const [file, ...rest] = files ?? []
    if (file === undefined || reading) return
    setNotice(null)
    setAgain(null)
    if (rest.length > 0) {
      setNotice('One file at a time, please.')
      return
    }
    setReading(true)
    const read = await readPiece(file)
    setReading(false)
    if (!read.ok) {
      setNotice(read.error)
      return
    }
    const found = { ...read, name: pieceName(file.name) }
    if (pieceNamed(piecesStorage.state, found.name) === null) await save(found)
    else setAgain(found)
  }

  const dropping = useFileDrop((files) => void take(files))
  const [last, ...others] = pieces

  return (
    <div className="flex flex-col gap-5">
      {last !== undefined && (
        <Card className="flex flex-col gap-3.5 p-5">
          <SectionLabel>Continue</SectionLabel>
          <PieceRow
            piece={last}
            first
            onOpen={() => onOpen(last.id)}
            key={last.id}
          />
        </Card>
      )}

      <Card
        className={cx(
          'flex flex-col gap-3 p-5',
          dropping && 'border-dashed border-info! bg-info-tint!',
        )}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <RaisedButton
            variant={last === undefined ? 'primary' : 'raised'}
            disabled={reading}
            onClick={() => input.current?.click()}
          >
            {reading ? 'Reading it…' : '＋ Add a piece'}
          </RaisedButton>
          <span className="flex-1 basis-56 text-[15px] text-ink-muted">
            {dropping
              ? 'Drop it here.'
              : 'A MusicXML file (.mxl, .musicxml or .xml), picked or dropped on this page. MuseScore exports them.'}
          </span>
          {/* No `accept`: phones grey out .musicxml with it, and a MuseScore
              file or a PDF gets told what to do instead. */}
          <input
            ref={input}
            type="file"
            className="hidden"
            aria-label="Score file"
            onChange={(e) => {
              void take(e.target.files)
              e.target.value = ''
            }}
          />
        </div>
        {notice !== null && (
          <p role="alert" className="text-[15px] text-danger">
            ✘ {notice}
          </p>
        )}
        {again !== null && (
          <div role="alert" className="flex flex-col gap-2.5">
            <span className="font-semibold">
              “{again.name}” is already here. Replace it with this file?
            </span>
            <div className="flex gap-2.5">
              <RaisedButton size="sm" onClick={() => void save(again)}>
                Replace it
              </RaisedButton>
              <RaisedButton
                size="sm"
                variant="outline"
                onClick={() => setAgain(null)}
              >
                Cancel
              </RaisedButton>
            </div>
          </div>
        )}
      </Card>

      {others.length > 0 && (
        <Card className="flex flex-col divide-y-2 divide-muted-border px-5 py-1.5">
          {others.map((piece) => (
            <div key={piece.id} className="py-3">
              <PieceRow piece={piece} onOpen={() => onOpen(piece.id)} />
            </div>
          ))}
        </Card>
      )}

      <KeyboardLine />
    </div>
  )
}

function PieceRow({
  piece,
  first = false,
  onOpen,
}: {
  piece: Piece
  first?: boolean
  onOpen: () => void
}) {
  const [menu, setMenu] = useState<'closed' | 'open' | 'removing'>('closed')
  const remove = usePieces((s) => s.remove)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        <span
          className={cx(
            'min-w-0 flex-1 break-words font-extrabold',
            first ? 'basis-full text-3xl sm:basis-0' : 'text-lg',
          )}
        >
          {piece.name}
        </span>
        <span className="text-[15px] text-ink-muted">
          {barCount(piece.bars)}
        </span>
        <RaisedButton
          variant={first ? 'primary' : 'raised'}
          size={first ? 'lg' : 'sm'}
          className={cx(first && 'flex-1 sm:flex-none sm:px-10')}
          onClick={onOpen}
        >
          {first ? 'Continue ▶' : 'Open'}
        </RaisedButton>
        <RaisedButton
          variant="outline"
          size="sm"
          aria-label={`More for ${piece.name}`}
          aria-expanded={menu !== 'closed'}
          onClick={() => setMenu(menu === 'closed' ? 'open' : 'closed')}
        >
          ⋯
        </RaisedButton>
      </div>
      {piece.marks !== undefined && (
        <SmallBarMap bars={piece.bars} marks={piece.marks} />
      )}
      {menu === 'open' && (
        <div className="flex justify-end">
          <RaisedButton
            size="sm"
            variant="outline"
            className="text-danger!"
            onClick={() => setMenu('removing')}
          >
            Remove…
          </RaisedButton>
        </div>
      )}
      {menu === 'removing' && (
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <span className="font-semibold">
            Remove “{piece.name}” from this browser?
          </span>
          <RaisedButton
            size="sm"
            className="border-danger! text-danger!"
            onClick={() => void remove(piece.id)}
          >
            Remove
          </RaisedButton>
          <RaisedButton
            size="sm"
            variant="outline"
            onClick={() => setMenu('closed')}
          >
            Keep it
          </RaisedButton>
        </div>
      )}
    </div>
  )
}

// Asked once, when a piece first needs it, and changed here.
function KeyboardLine() {
  const keyboard = usePieces((s) => s.keyboard)
  const pick = usePieces((s) => s.pickKeyboard)
  const [changing, setChanging] = useState(false)
  if (keyboard === null) return null
  return (
    <div className="flex flex-wrap items-center gap-3 text-[15px] text-ink-muted">
      {changing ? (
        <>
          Keys on your keyboard:
          <KeyboardSizes
            picked={keyboard}
            onPick={(size) => {
              pick(size)
              setChanging(false)
            }}
          />
        </>
      ) : (
        <>
          Your keyboard has {keyboard} keys.
          <button
            type="button"
            className="font-semibold text-info-light underline"
            onClick={() => setChanging(true)}
          >
            Change
          </button>
        </>
      )}
    </div>
  )
}

// Takes files dropped anywhere on the page, and says while some are over it.
function useFileDrop(onFiles: (files: FileList) => void): boolean {
  const [over, setOver] = useState(false)
  const latest = useRef(onFiles)
  useEffect(() => {
    latest.current = onFiles
  })
  useEffect(() => {
    const hasFiles = (event: DragEvent) =>
      event.dataTransfer?.types.includes('Files') ?? false
    const onOver = (event: DragEvent) => {
      if (!hasFiles(event)) return
      // Without this the browser opens the file in place of the app.
      event.preventDefault()
      setOver(true)
    }
    const onLeave = (event: DragEvent) => {
      if (event.relatedTarget === null) setOver(false)
    }
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setOver(false)
      if (event.dataTransfer) latest.current(event.dataTransfer.files)
    }
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [])
  return over
}
