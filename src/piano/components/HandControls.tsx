import { useSettings } from '../store/settingsStore'
import { practiceStore } from '../store/practiceStore'
import {
  CHORD_HAND_PICKS,
  handLabel,
  isScalePreset,
  SCALE_HAND_PICKS,
  type ChordHandPick,
  type Pool,
} from '../practice'
import type { Hand } from '../theory'
import { Chip, Toggle } from '../../shared/ui/ui'

const LABELS: Record<ChordHandPick, string> = {
  any: 'Any',
  rh: 'RH',
  lh: 'LH',
  both: 'Both',
}

function HandChips<T extends ChordHandPick>({
  picks,
  picked,
  onPick,
}: {
  picks: readonly T[]
  picked: T
  onPick: (pick: T) => void
}) {
  return (
    <div className="flex gap-1.5">
      {picks.map((id) => (
        <Chip
          key={id}
          selected={picked === id}
          onClick={() => {
            if (id !== picked) onPick(id)
          }}
          className="px-3 py-1 text-sm"
        >
          {LABELS[id]}
        </Chip>
      ))}
    </div>
  )
}

// Scale hand (§3.6, §6.6): which hand runs are dealt for — each hand's runs
// are combos of their own, so this moves the pool, and the store re-expands
// it. Offered in the session sheet and Settings alike, writing straight
// through to the one persisted setting.
export function ScaleHandChips() {
  const hand = useSettings((s) => s.settings.scaleHand)
  const update = useSettings((s) => s.update)
  return (
    <HandChips
      picks={SCALE_HAND_PICKS}
      picked={hand}
      onPick={(scaleHand) => {
        update({ scaleHand })
        practiceStore.getState().refreshHand('scales')
      }}
    />
  )
}

// Chord hand (§3.3), likewise.
export function ChordHandChips() {
  const hand = useSettings((s) => s.settings.chordHand)
  const update = useSettings((s) => s.update)
  return (
    <HandChips
      picks={CHORD_HAND_PICKS}
      picked={hand}
      onPick={(chordHand) => {
        update({ chordHand })
        practiceStore.getState().refreshHand('chords')
      }}
    />
  )
}

// The hand a prompt, a card or a grade is for (§7.1, §7.3).
export function HandTag({ hand }: { hand: Hand }) {
  return (
    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold tracking-wide text-slate-900">
      {handLabel(hand)}
    </span>
  )
}

// The hands the letters of a preset's chords are for (§3.3): none on Any, nor in
// a preset no single hand can play, nor on Scales, where there is always one.
const gradedHands = (pool: Pool): readonly Hand[] =>
  isScalePreset(pool.preset) ? [] : pool.hands

export function HandTags({ pool }: { pool: Pool }) {
  return gradedHands(pool).map((hand) => <HandTag key={hand} hand={hand} />)
}

// A new hand's letters start blank, which must not read as something lost, so it
// is said while a passed chord has none but was graded before. One only shown to
// be known (§5.5) never had any.
export function HandNote({ pool }: { pool: Pool }) {
  const hands = gradedHands(pool)
  const blank =
    hands.length > 0 &&
    pool
      .passList()
      .some(
        (chord) =>
          chord.passed &&
          !chord.setAside &&
          chord.grade === null &&
          pool.playedOtherwise(chord.key),
      )
  if (!blank) return null
  return (
    <p className="text-[13px] text-ink-muted">
      {hands.length > 1
        ? 'Graded for each hand: no letter until one has played the chord.'
        : `Graded for your ${hands[0] === 'lh' ? 'left' : 'right'} hand: no letter until it has played the chord.`}{' '}
      What you passed stays passed, and your earlier grades are kept.
    </p>
  )
}

// Show fingering (§6.6, §7.3): the prompt's fingering line — each finger over
// the note it plays — and the keyboard's thumb marks. Off keeps a run pure
// recall.
export function FingeringToggle() {
  const shown = useSettings((s) => s.settings.scaleFingeringShown)
  const update = useSettings((s) => s.update)
  return (
    <Toggle
      checked={shown}
      onChange={(v) => update({ scaleFingeringShown: v })}
      aria-label="Show fingering"
    />
  )
}
