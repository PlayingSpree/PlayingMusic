import { useEffect } from 'react'
import { Card, RaisedButton } from '../../shared/ui/ui'
import { barMap, type BarMark, type BarRange } from '../practice/pieces'
import { usePieces, type OpenPiece } from '../store/piecesStore'
import { LargeBarMap } from './BarMap'
import { barsClean, barsNamed, barsToCome, countOf } from './barWords'

// The end of playing a piece, where other sessions have their Report (PIANO.md
// §7.4): which bars go wrong, and the ones to go on with, a key away.
export function PieceMap({
  open,
  next,
  marks,
  playable,
  onHome,
}: {
  open: OpenPiece
  next: BarRange | null
  marks: readonly BarMark[]
  playable: boolean
  onHome: () => void
}) {
  const playNext = usePieces((s) => s.playNext)
  const playAgain = usePieces((s) => s.playAgain)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onHome()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onHome])

  const bars = open.written?.bars ?? []
  const map = barMap(bars.length, marks)
  const more = barsToCome(map)
  const own = open.choices.bars
  return (
    <main className="fixed inset-0 z-10 overflow-y-auto bg-surface pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-ink">
      <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center gap-5 p-4 sm:p-8">
        <header className="flex flex-col gap-1">
          <span className="font-semibold break-words text-ink-soft">
            🎼 {open.name}
          </span>
          <h1 className="text-3xl font-extrabold tracking-tight">
            {barsClean(map)}
          </h1>
          {more !== null && (
            <span className="text-[15px] text-ink-muted">{more}</span>
          )}
        </header>

        <Card className="flex flex-col gap-3 p-4">
          <span className="text-[15px] text-ink-soft">
            {next !== null
              ? next.from === next.to
                ? 'The bar that goes wrong most.'
                : 'The worst bars, side by side.'
              : countOf(map, 'slipped') > 0
                ? 'What still goes wrong is in the other hand.'
                : 'Nothing goes wrong any more.'}
          </span>
          <div className="flex flex-wrap gap-3">
            <RaisedButton
              autoFocus
              variant="primary"
              size="lg"
              className="flex-1 basis-64"
              onClick={playNext}
            >
              {next === null
                ? 'Play the whole piece'
                : `Loop ${barsNamed(bars, next)}`}{' '}
              ▶
              {playable && (
                <span className="text-sm font-semibold">any key</span>
              )}
            </RaisedButton>
            {(next !== null || own !== null) && (
              <RaisedButton size="lg" onClick={playAgain}>
                {own === null
                  ? 'Play it again'
                  : `Loop ${barsNamed(bars, own)} again`}
              </RaisedButton>
            )}
            <RaisedButton variant="outline" size="lg" onClick={onHome}>
              Home
            </RaisedButton>
          </div>
        </Card>

        <LargeBarMap bars={bars} marks={marks} next={next} />
      </div>
    </main>
  )
}
