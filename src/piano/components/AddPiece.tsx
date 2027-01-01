import { useEffect, useRef, useState } from 'react'
import { cx } from '../../shared/ui/cx'
import { Card, RaisedButton } from '../../shared/ui/ui'
import { pieceName, type WrittenPiece } from '../practice/pieces'
import { pieceNamed, piecesStorage } from '../storage'
import { piecesStore } from '../store/piecesStore'
import { readPiece, readSavedPiece } from './readPiece'

interface Found {
  name: string
  bytes: Uint8Array<ArrayBuffer>
  written: WrittenPiece
}

// Adding a piece (PIANO.md §6.9), by button or, where it `drops`, by dropping its
// file anywhere on the page. One on the page may take drops, or a file would be
// added twice.
export function AddPiece({
  variant,
  drops = false,
  className,
  onAdded,
}: {
  variant: 'primary' | 'raised'
  drops?: boolean
  className?: string
  onAdded: (id: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // A file with the name of a piece already here, until the player says.
  const [again, setAgain] = useState<Found | null>(null)

  const save = async ({ name, bytes, written }: Found) => {
    setAgain(null)
    // Its notes have to be read before the new file takes its place.
    const old = pieceNamed(piecesStorage.state, name)
    let before = null
    if (old?.fingers || old?.trouble) {
      setReading(true)
      before = await readSavedPiece(old.id)
      setReading(false)
    }
    const id = await piecesStore.getState().add(name, bytes, written, before)
    if (id === null) {
      setNotice(
        `“${name}” couldn’t be saved: this browser’s storage is full or turned off.`,
      )
    } else {
      onAdded(id)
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

  const dropping = useFileDrop(drops ? (files) => void take(files) : null)

  return (
    <Card
      className={cx(
        'flex flex-col gap-3 p-5',
        dropping && 'border-dashed border-info! bg-info-tint!',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <RaisedButton
          variant={variant}
          disabled={reading}
          onClick={() => input.current?.click()}
        >
          {reading ? 'Reading it…' : '＋ Add a piece'}
        </RaisedButton>
        <span className="flex-1 basis-56 text-[15px] text-ink-muted">
          {dropping
            ? 'Drop it here.'
            : `A MusicXML file (.mxl, .musicxml or .xml)${drops ? ', picked or dropped on this page' : ''}. MuseScore exports them.`}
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
  )
}

// Takes files dropped anywhere on the page, and says while some are over it.
function useFileDrop(onFiles: ((files: FileList) => void) | null): boolean {
  const [over, setOver] = useState(false)
  const latest = useRef(onFiles)
  useEffect(() => {
    latest.current = onFiles
  })
  const takes = onFiles !== null
  useEffect(() => {
    if (!takes) return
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
      if (event.dataTransfer) latest.current?.(event.dataTransfer.files)
    }
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [takes])
  return over
}
