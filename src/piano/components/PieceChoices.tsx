import { cx } from '../../shared/ui/cx'
import { Stepper } from '../../shared/ui/ui'
import {
  FASTEST_SPEED,
  HANDS,
  SLOWEST_SPEED,
  SPEED_STEP,
  type Hands,
  type InTimeOption,
} from '../practice/pieces'
import {
  barsOf,
  hasHands,
  speedOf,
  usePieces,
  type OpenPiece,
} from '../store/piecesStore'
import { barNumbers } from './barWords'

const HAND_LABELS: Record<Hands, string> = {
  left: 'Left',
  both: 'Both',
  right: 'Right',
}

// The second one says what the signs on the score are.
const OPTIONS: readonly { option: InTimeOption; label: string }[] = [
  { option: 'climbs', label: 'Speed climbs' },
  { option: 'straightOn', label: 'Loop without count-in' },
  { option: 'earlyLate', label: '◂ Early, late ▸' },
  { option: 'stallWaits', label: 'Wait when I stall' },
]

// What is being practiced (PIANO.md §6.9), there to change at any time: small,
// since the score needs the room.
export function PieceChoices({
  open,
  playable,
  picking,
  onPicking,
}: {
  open: OpenPiece
  playable: boolean
  picking: boolean // bars, by tapping them on the score
  onPicking: (picking: boolean) => void
}) {
  const pickHands = usePieces((s) => s.pickHands)
  const pickBars = usePieces((s) => s.pickBars)
  const pickPace = usePieces((s) => s.pickPace)
  const pickSpeed = usePieces((s) => s.pickSpeed)
  const pickRepeats = usePieces((s) => s.pickRepeats)
  const pickOption = usePieces((s) => s.pickOption)
  const { pace, repeats } = open.choices
  const speed = speedOf(open)
  const loop = (open.suggested ?? open.choices).bars
  const all = open.written?.bars ?? []
  const bars = barsOf(open)
  return (
    <div className="flex flex-wrap gap-x-2 gap-y-2 px-4 pb-3 sm:px-6">
      {playable && hasHands(open) && (
        <Group label="Hands">
          {HANDS.map((hands) => (
            <Choice
              key={hands}
              picked={open.choices.hands === hands}
              onPick={() => pickHands(hands)}
            >
              {HAND_LABELS[hands]}
            </Choice>
          ))}
        </Group>
      )}
      <Group label="Bars">
        <Choice
          picked={loop === null && !picking}
          onPick={() => {
            onPicking(false)
            pickBars(null)
          }}
        >
          All bars
        </Choice>
        <Choice
          picked={loop !== null || picking}
          onPick={() => onPicking(!picking)}
        >
          {loop === null || picking ? (
            'Loop…'
          ) : (
            <>
              {/* On a phone the beats would take a line from the score, which
                  shows them anyway. */}
              <span className="sm:hidden">
                Loop {barNumbers(all, { from: bars.from, to: bars.to })}
              </span>
              <span className="max-sm:hidden">
                Loop {barNumbers(all, bars)}
              </span>
            </>
          )}
        </Choice>
      </Group>
      {loop === null && open.written?.order && (
        <Group label="Repeats">
          <Choice picked={repeats} onPick={() => pickRepeats(!repeats)}>
            Repeats
          </Choice>
        </Group>
      )}
      {playable && (
        <Group label="Pace">
          <Choice picked={pace === 'waits'} onPick={() => pickPace('waits')}>
            Waits for me
          </Choice>
          <Choice picked={pace === 'time'} onPick={() => pickPace('time')}>
            In time
          </Choice>
        </Group>
      )}
      <Group label="On the score">
        <Choice
          picked={open.choices.trouble}
          onPick={() => pickOption('trouble', !open.choices.trouble)}
        >
          Trouble notes
        </Choice>
      </Group>
      {playable && pace === 'time' && (
        <Stepper
          label="speed"
          value={`${speed}%`}
          onDecrement={() => pickSpeed(speed - SPEED_STEP)}
          onIncrement={() => pickSpeed(speed + SPEED_STEP)}
          decDisabled={speed <= SLOWEST_SPEED}
          incDisabled={speed >= FASTEST_SPEED}
        />
      )}
      {playable && pace === 'time' && (
        <Group label="In time">
          {OPTIONS.filter(
            ({ option }) => option !== 'straightOn' || loop !== null,
          ).map(({ option, label }) => (
            <Choice
              key={option}
              picked={open.choices[option]}
              onPick={() => pickOption(option, !open.choices[option])}
            >
              {label}
            </Choice>
          ))}
        </Group>
      )}
    </div>
  )
}

function Group({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex gap-0.5 rounded-[14px] border-2 border-muted-border p-0.5"
    >
      {children}
    </div>
  )
}

function Choice({
  picked,
  onPick,
  children,
}: {
  picked: boolean
  onPick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={picked}
      onClick={onPick}
      className={cx(
        'rounded-[10px] border-2 px-1 py-1 text-[13px] whitespace-nowrap min-[400px]:px-2 sm:px-2.5 sm:text-sm',
        picked
          ? 'border-primary bg-primary-tint font-extrabold text-primary-light'
          : 'border-transparent font-semibold text-ink-soft',
      )}
    >
      {children}
    </button>
  )
}
