import { cx } from '../../shared/ui/cx'
import { RaisedButton } from '../../shared/ui/ui'
import {
  besideNote,
  fingerNotes,
  FINGERS,
  shownFinger,
  type FingerNumber,
  type WrittenNote,
  type WrittenPiece,
} from '../practice/pieces'
import { usePieces } from '../store/piecesStore'
import { noteNamed } from './barWords'

// Where the keyboard is, while the ringed note's finger number is put in
// (PIANO.md §6.9). It stays until it is closed.
export function FingerRow({
  written: { notes, bars },
  part,
  hands,
  ringed,
  numbers,
}: {
  written: WrittenPiece
  part: number | null
  hands: boolean // whether there is more than one to name
  ringed: WrittenNote
  numbers: readonly FingerNumber[]
}) {
  const ringNote = usePieces((s) => s.ringNote)
  const moveRing = usePieces((s) => s.moveRing)
  const putFinger = usePieces((s) => s.putFinger)
  const among = fingerNotes(
    notes.filter((note) => part === null || note.part === part),
  )
  const shown = shownFinger(numbers, bars, ringed)
  return (
    <div
      role="group"
      aria-label="Finger number"
      className="mx-auto flex max-w-xl flex-col gap-2 pt-1"
    >
      <div className="flex items-center gap-3">
        <b role="status" className="min-w-0 flex-1 text-[15px]">
          {noteNamed(among, bars, ringed, hands)}
        </b>
        <RaisedButton
          variant="primary"
          size="sm"
          onClick={() => ringNote(null)}
        >
          Done
        </RaisedButton>
      </div>
      <div className="flex gap-1.5">
        <Key
          label="Note before"
          disabled={besideNote(among, ringed, -1) === null}
          onPress={() => moveRing(-1)}
        >
          ◂
        </Key>
        {FINGERS.map((finger) => (
          <Key
            key={finger}
            label={`Finger ${finger}`}
            picked={shown === `${finger}`}
            onPress={() => putFinger(finger)}
          >
            {finger}
          </Key>
        ))}
        <Key
          label="No number"
          disabled={shown === null}
          onPress={() => putFinger(null)}
        >
          ✕
        </Key>
        <Key
          label="Note after"
          disabled={besideNote(among, ringed, 1) === null}
          onPress={() => moveRing(1)}
        >
          ▸
        </Key>
      </div>
    </div>
  )
}

function Key({
  label,
  picked,
  disabled = false,
  onPress,
  children,
}: {
  label: string
  picked?: boolean
  disabled?: boolean
  onPress: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={picked}
      disabled={disabled}
      onClick={onPress}
      className={cx(
        'h-12 min-w-0 flex-1 touch-manipulation rounded-[14px] border-2 text-xl font-extrabold disabled:opacity-40',
        picked
          ? 'border-primary bg-primary-tint text-primary-light'
          : 'border-card-border bg-card text-ink',
      )}
    >
      {children}
    </button>
  )
}
