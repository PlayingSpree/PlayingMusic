import { useEffect, useState } from 'react'
import { primeOnFirstGesture } from '../../shared/audio/context'
import { cx } from '../../shared/ui/cx'
import { Card, RaisedButton, SectionLabel } from '../../shared/ui/ui'
import type { Piece } from '../storage'
import { usePieces } from '../store/piecesStore'
import { AddPiece } from './AddPiece'
import { SmallBarMap } from './BarMap'
import { loadPieceSheet } from './loadPiece'
import { KeyboardSizes } from './PieceStage'

const barCount = (bars: number) => `${bars} bar${bars === 1 ? '' : 's'}`

// Home's Pieces tab (PIANO.md §7.1): the piece played last with Continue, the
// others under it, and adding one. No session sheet and no length: a piece is as
// long as it is.
export function PiecesHome({ onOpen }: { onOpen: (id: string) => void }) {
  const pieces = usePieces((s) => s.pieces)

  // Nothing else on this tab may have asked for sound yet, and on an iPhone
  // Listen needs a tap ahead of it.
  useEffect(() => primeOnFirstGesture(), [])
  // Here before the first piece needs it.
  useEffect(() => {
    loadPieceSheet().catch(() => {})
  }, [])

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

      <AddPiece
        variant={last === undefined ? 'primary' : 'raised'}
        drops
        onAdded={onOpen}
      />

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
