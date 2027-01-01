import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { cx } from '../../shared/ui/cx'
import { Card, RaisedButton } from '../../shared/ui/ui'
import {
  barNumber,
  CLEAN_PASSES,
  pageBar,
  KEYBOARD_SIZES,
  likelyPiano,
  type BarMark,
  type FingerNumber,
  type TroubleNote,
  type WrittenPiece,
} from '../practice/pieces'
import {
  barsOf,
  hasHands,
  piecesStore,
  speedOf,
  usePieces,
  type OpenPiece,
} from '../store/piecesStore'
import { fingersKept, ordinal } from './barWords'
import { CountNumber } from './CountNumber'
import { FingerRow } from './FingerRow'
import { keepTicking } from './keepTicking'
import { loadPieceSheet } from './loadPiece'
import { useMissingMidi } from './missingMidi'
import { PieceChoices } from './PieceChoices'
import { PieceKeyboard } from './PieceKeyboard'
import { PieceMap } from './PieceMap'

const PieceSheet = lazy(() =>
  // An update taken in another window has replaced the file (DESIGN.md §5).
  loadPieceSheet().catch(() => ({ default: NotLoaded })),
)

const drawn = (written: WrittenPiece) => piecesStore.getState().drawn(written)
const NO_MARKS: readonly BarMark[] = []
const NO_FINGERS: readonly FingerNumber[] = []
const NO_TROUBLE: readonly TroubleNote[] = []
const undrawable = () => piecesStore.getState().undrawable()

// A piece on the Stage (PIANO.md §6.9): its score, and the keyboard at the foot.
// It fills the screen and only the score scrolls. Without MIDI there is still
// the score and Listen, and the foot says what playing needs.
// Over it, once the playing is, the bar map.
export function PieceStage({ onEnd }: { onEnd: () => void }) {
  const open = usePieces((s) => s.open)
  const listening = usePieces((s) => s.listening)
  const listen = usePieces((s) => s.listen)
  const restart = usePieces((s) => s.restart)
  const marks = usePieces(
    (s) => s.pieces.find(({ id }) => id === s.open?.id)?.marks ?? NO_MARKS,
  )
  const fingers = usePieces(
    (s) => s.pieces.find(({ id }) => id === s.open?.id)?.fingers ?? NO_FINGERS,
  )
  const trouble = usePieces((s) =>
    s.open?.choices.trouble
      ? (s.pieces.find(({ id }) => id === s.open?.id)?.trouble ?? NO_TROUBLE)
      : NO_TROUBLE,
  )
  const ringNote = usePieces((s) => s.ringNote)
  const pickBars = usePieces((s) => s.pickBars)
  const end = usePieces((s) => s.end)
  // Picking a loop on the score: null when not, else its first bar once tapped.
  const [picking, setPicking] = useState<{ first: number | null } | null>(null)
  const phase = open?.session?.clock?.phase
  const beating = phase === 'counting' || phase === 'playing'
  useEffect(() => {
    if (!beating) return
    return keepTicking(() => piecesStore.getState().tick())
  }, [beating])
  const scroller = useRef<HTMLDivElement>(null)
  const missing = useMissingMidi({
    title: 'Playing a piece needs MIDI',
    here: 'The score and Listen work right here.',
  })

  if (open === null) return null
  const { session, written, content, problem, part, map, ringed } = open
  // A question over the score comes first.
  const isAsked =
    open.asks === 'part' || (open.asks === 'keyboard' && missing === null)
  // The map came up first, and what it starts is a choice of bars itself.
  if (map !== null && picking !== null) setPicking(null)
  const spot = session?.spots[session.follow.position]
  const bars = barsOf(open)
  const looping = (open.suggested ?? open.choices).bars !== null
  const all = written?.bars ?? []
  // By the order of playing, which has a bar repeated twice.
  const { order = null } = session?.piece ?? {}
  const first = order ? 0 : bars.from
  const last = order ? order.length - 1 : bars.to
  const now = spot?.bar ?? (session?.follow.done ? last : first)
  const past = session?.follow.done ? last + 1 : now
  const bar = order?.[now] ?? now
  const times = order?.slice(0, now + 1).filter((b) => b === bar).length ?? 1
  const started = (session?.follow.position ?? 0) > 0

  const pickBar = (tapped: number) => {
    const first = picking?.first ?? null
    if (first === null) {
      setPicking({ first: tapped })
      return
    }
    setPicking(null)
    pickBars({ from: Math.min(first, tapped), to: Math.max(first, tapped) })
  }

  return (
    <>
      <main
        inert={map !== null}
        className="fixed inset-0 flex flex-col bg-surface pt-(--inset-top) pb-[env(safe-area-inset-bottom)] text-ink"
      >
        <header className="flex flex-wrap items-center gap-x-3.5 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-6">
          <span className="max-w-full truncate font-semibold text-ink-soft sm:max-w-[40%]">
            🎼 {open.name}
          </span>
          <div className="order-last h-3 min-w-24 flex-1 basis-1/3 overflow-hidden rounded-full bg-track sm:order-none sm:basis-0">
            <div
              className="h-full rounded-full bg-primary"
              style={{
                width: `${(100 * (past - first)) / (last - first + 1)}%`,
              }}
            />
          </div>
          {session !== null && (
            <span className="order-last text-sm font-semibold whitespace-nowrap tabular-nums text-ink-muted sm:order-none">
              bar {barNumber(all, bar)} / {barNumber(all, all.length - 1)}
              {times > 1 && (
                <>
                  {' '}
                  · {ordinal(times)}
                  <span className="max-sm:sr-only"> time</span>
                </>
              )}
            </span>
          )}
          <span className="flex-1 sm:hidden" />
          {started && (
            <RaisedButton variant="outline" size="sm" onClick={restart}>
              ↺ <span className="max-sm:sr-only">Start over</span>
            </RaisedButton>
          )}
          <RaisedButton size="sm" disabled={written === null} onClick={listen}>
            {listening ? '■ Stop' : '🔊 Listen'}
          </RaisedButton>
          <RaisedButton
            variant="outline"
            size="sm"
            onClick={() => {
              setPicking(null)
              if (!end()) onEnd()
            }}
          >
            End
          </RaisedButton>
        </header>

        {session !== null && (
          <PieceChoices
            open={open}
            playable={missing === null}
            picking={picking !== null}
            onPicking={(on) => {
              ringNote(null)
              setPicking(on ? { first: null } : null)
            }}
          />
        )}

        <div className="relative min-h-0 flex-1 px-2 pb-3 sm:px-6">
          <div
            ref={scroller}
            className="relative h-full overflow-y-auto rounded-[14px] bg-slate-100 px-1 text-black shadow-hard sm:px-4"
          >
            {problem !== null ? (
              <Problem problem={problem} />
            ) : (
              content !== null && (
                <Suspense fallback={null}>
                  <PieceSheet
                    content={content}
                    part={part}
                    session={session}
                    bars={bars}
                    marks={marks}
                    fingers={fingers}
                    trouble={trouble}
                    ringed={ringed}
                    earlyLate={open.choices.earlyLate}
                    straightOn={open.choices.straightOn}
                    picked={picking?.first ?? null}
                    onPickBar={picking === null ? null : pickBar}
                    onMoveLoop={
                      picking === null && ringed === null && looping
                        ? pickBars
                        : null
                    }
                    onTapNote={picking === null && !isAsked ? ringNote : null}
                    playable={missing === null}
                    scroller={scroller}
                    onDrawn={drawn}
                    onFail={undrawable}
                  />
                </Suspense>
              )
            )}
          </div>
          <Question open={open} playable={missing === null} />
          {picking !== null && (
            <Over>
              <b className="text-lg">
                {picking.first === null
                  ? 'Tap the first bar to loop.'
                  : 'Now the last one, or the same again. Then drag either end to a note.'}
              </b>
            </Over>
          )}
          {missing === null &&
            picking === null &&
            map === null &&
            ringed === null &&
            !listening &&
            session?.spots.length !== 0 &&
            session?.clock &&
            phase !== 'playing' && (
              <Over>
                {phase === 'counting' ? (
                  <>
                    <CountNumber count={session.clock.count} />
                    {session.because === 'stalled' && (
                      <b>
                        Again from bar{' '}
                        {barNumber(all, pageBar(session.piece, now))}
                      </b>
                    )}
                    {session.because === 'climbed' && (
                      <b>Now at {speedOf(open)}%</b>
                    )}
                    {session.because === null && session.runs !== null && (
                      <b>
                        {speedOf(open)}% · {session.runs} of {CLEAN_PASSES}{' '}
                        clean
                      </b>
                    )}
                  </>
                ) : (
                  <b className="text-lg">Any key starts the count-in.</b>
                )}
              </Over>
            )}
          {missing === null &&
            picking === null &&
            ringed === null &&
            session?.spots.length === 0 && (
              <Over>
                <b className="text-lg">
                  {session.hands === 'both'
                    ? 'There is nothing to play in these bars.'
                    : `The ${session.hands} hand has nothing to play in these bars.`}
                </b>
              </Over>
            )}
        </div>

        <footer className="px-4 pb-3">
          {open.kept !== null && (
            <p role="status" className="pb-2 text-center text-[15px]">
              {fingersKept(open.kept)}
            </p>
          )}
          {ringed !== null && written !== null ? (
            <FingerRow
              written={written}
              part={part}
              hands={hasHands(open)}
              ringed={ringed}
              numbers={fingers}
            />
          ) : missing !== null ? (
            <div role="status" className="py-2 text-center">
              <b>{missing.title}</b>
              <p className="text-[15px] text-ink-muted">{missing.body}</p>
            </div>
          ) : (
            session !== null && <PieceKeyboard session={session} />
          )}
        </footer>
      </main>
      {map !== null && (
        <PieceMap
          open={open}
          next={map.next}
          marks={marks}
          playable={missing === null}
          onHome={onEnd}
        />
      )}
    </>
  )
}

// A card over the foot of the score.
function Over({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-8 flex justify-center px-4">
      <Card
        role="status"
        className="pointer-events-auto flex max-w-xl flex-col items-center gap-3 px-6 py-4 text-center"
      >
        {children}
      </Card>
    </div>
  )
}

const PROBLEMS = {
  missing:
    'This browser no longer has the file. Add it again under the same name.',
  unreadable:
    'This file can’t be read as a score. Export it again and add it under the same name.',
  unloaded: 'The score reader didn’t load. Reload the page and try again.',
}

function Problem({ problem }: { problem: keyof typeof PROBLEMS }) {
  return (
    <p role="alert" className="p-8 text-center font-semibold text-slate-800">
      {PROBLEMS[problem]}
    </p>
  )
}

const NotLoaded = () => <Problem problem="unloaded" />

// What has to be known once before the first note.
function Question({ open, playable }: { open: OpenPiece; playable: boolean }) {
  const pickPart = usePieces((s) => s.pickPart)
  const pickKeyboard = usePieces((s) => s.pickKeyboard)
  if (open.asks === 'part' && open.written !== null) {
    const { parts } = open.written
    const likely = likelyPiano(parts)
    return (
      <Over>
        <b className="text-lg">Which one is the piano?</b>
        <div className="flex flex-wrap justify-center gap-2.5">
          {parts.map(({ name }, i) => (
            <RaisedButton
              key={i}
              className={cx(i === likely && 'border-primary!')}
              onClick={() => pickPart(i)}
            >
              {name || `Instrument ${i + 1}`}
            </RaisedButton>
          ))}
        </div>
      </Over>
    )
  }
  if (open.asks === 'keyboard' && playable) {
    return (
      <Over>
        <b className="text-lg">How many keys does your keyboard have?</b>
        <span className="text-[15px] text-ink-muted">
          This piece goes past 49. The app plays what yours doesn’t reach.
        </span>
        <KeyboardSizes onPick={pickKeyboard} />
      </Over>
    )
  }
  return null
}

export function KeyboardSizes({
  picked = null,
  onPick,
}: {
  picked?: number | null
  onPick: (size: (typeof KEYBOARD_SIZES)[number]) => void
}) {
  return (
    <div className="flex flex-wrap justify-center gap-2.5">
      {KEYBOARD_SIZES.map((size) => (
        <RaisedButton
          key={size}
          size="sm"
          aria-pressed={size === picked}
          className={cx(size === picked && 'border-primary!')}
          onClick={() => onPick(size)}
        >
          {size}
        </RaisedButton>
      ))}
    </div>
  )
}
