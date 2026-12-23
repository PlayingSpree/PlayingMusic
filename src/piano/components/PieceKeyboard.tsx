import { SHOW_KEYS_AFTER, spotKeys } from '../practice/pieces'
import { useMidi } from '../store/midiStore'
import type { PieceSession } from '../store/piecesStore'
import { NO_NOTES, rangeFor, whiteKeys } from './keyboardRange'
import { Keys } from './KeyboardView'

const KEY_WIDTH = 36
const FRAME = 56
// Smaller than a chord's keyboard: here the score needs the room.
const SIZE = 0.75

// The keyboard under a piece (PIANO.md §6.9): what is held, what was wrong, and
// after enough slips on a spot, its keys. As wide as the piece needs, and never
// folded, since it is the octave that counts.
export function PieceKeyboard({ session }: { session: PieceSession }) {
  const held = useMidi((s) => s.heldNotes)
  const { spots, follow } = session
  const spot = spots[follow.position]
  const range = rangeFor(spots.flatMap(spotKeys))
  const width = whiteKeys(range).length * KEY_WIDTH + FRAME
  return (
    <div style={{ zoom: Math.min(SIZE, window.innerWidth / width) }}>
      <Keys
        range={range}
        thumbs={NO_NOTES}
        marks={{
          held,
          wrong: new Set(follow.wrong),
          next: NO_NOTES,
          done: NO_NOTES,
          expected:
            spot !== undefined && follow.slips >= SHOW_KEYS_AFTER
              ? new Set(spotKeys(spot))
              : NO_NOTES,
          from: NO_NOTES,
        }}
      />
    </div>
  )
}
