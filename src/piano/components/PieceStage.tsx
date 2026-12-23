import { lazy, Suspense, useRef, type ReactNode } from 'react'
import { cx } from '../../shared/ui/cx'
import { Card, RaisedButton } from '../../shared/ui/ui'
import {
  KEYBOARD_SIZES,
  likelyPiano,
  type WrittenPiece,
} from '../practice/pieces'
import { piecesStore, usePieces, type OpenPiece } from '../store/piecesStore'
import { loadPieceSheet } from './loadPiece'
import { useMissingMidi } from './missingMidi'
import { PieceKeyboard } from './PieceKeyboard'

const PieceSheet = lazy(() =>
  // An update taken in another window has replaced the file (DESIGN.md §5).
  loadPieceSheet().catch(() => ({ default: NotLoaded })),
)

const drawn = (written: WrittenPiece) => piecesStore.getState().drawn(written)
const undrawable = () => piecesStore.getState().undrawable()

// A piece on the Stage (PIANO.md §6.9): its score, and the keyboard at the foot.
// It fills the screen and only the score scrolls. Without MIDI there is still
// the score and Listen, and the foot says what playing needs.
export function PieceStage({ onEnd }: { onEnd: () => void }) {
  const open = usePieces((s) => s.open)
  const listening = usePieces((s) => s.listening)
  const listen = usePieces((s) => s.listen)
  const restart = usePieces((s) => s.restart)
  const scroller = useRef<HTMLDivElement>(null)
  const missing = useMissingMidi({
    title: 'Playing a piece needs MIDI',
    here: 'The score and Listen work right here.',
  })

  if (open === null) return null
  const { session, written, content, problem, part } = open
  const spot = session?.spots[session.follow.position]
  const bars = written?.bars.length ?? 0
  const bar = spot?.bar ?? (session === null ? 0 : bars)
  const started = (session?.follow.position ?? 0) > 0

  return (
    <main className="fixed inset-0 flex flex-col bg-surface pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-ink">
      <header className="flex flex-wrap items-center gap-x-3.5 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-6">
        <span className="max-w-full truncate font-semibold text-ink-soft sm:max-w-[40%]">
          🎼 {open.name}
        </span>
        <div className="order-last h-3 min-w-24 flex-1 basis-1/2 overflow-hidden rounded-full bg-track sm:order-none sm:basis-0">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${bars > 0 ? (100 * bar) / bars : 0}%` }}
          />
        </div>
        {session !== null && (
          <span className="order-last text-sm font-semibold whitespace-nowrap tabular-nums text-ink-muted sm:order-none">
            bar {Math.min(bars, bar + 1)} / {bars}
          </span>
        )}
        <span className="flex-1 sm:hidden" />
        {started && (
          <RaisedButton variant="outline" size="sm" onClick={restart}>
            ↺ Start over
          </RaisedButton>
        )}
        <RaisedButton size="sm" disabled={written === null} onClick={listen}>
          {listening ? '■ Stop' : '🔊 Listen'}
        </RaisedButton>
        <RaisedButton variant="outline" size="sm" onClick={onEnd}>
          End
        </RaisedButton>
      </header>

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
        {missing === null && session?.follow.done && (
          <Over>
            <span className="text-xl font-extrabold">
              That’s the whole piece.
            </span>
            <div className="flex gap-2.5">
              <RaisedButton variant="primary" onClick={restart}>
                Play it again ▶
              </RaisedButton>
              <RaisedButton onClick={onEnd}>Home</RaisedButton>
            </div>
          </Over>
        )}
      </div>

      <footer className="px-4 pb-3">
        {missing !== null ? (
          <div role="status" className="py-2 text-center">
            <b>{missing.title}</b>
            <p className="text-[15px] text-ink-muted">{missing.body}</p>
          </div>
        ) : (
          session !== null && <PieceKeyboard session={session} />
        )}
      </footer>
    </main>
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
