import { lazy, Suspense, useEffect } from 'react'
import { cx } from '../../shared/ui/cx'
import { RaisedButton } from '../../shared/ui/ui'
import {
  notesShare,
  paceOf,
  PLACEMENT_PAGES,
  strayText,
} from '../practice/reading'
import type { BeatClock } from '../practice/beat'
import {
  barsEntered,
  pagesToRead,
  readingStore,
  useReading,
  type GradedPage,
  type ReadingSession,
} from '../store/readingStore'
import { CountNumber } from './CountNumber'
import { gradeRing, gradeText } from './grades'
import { loadScore } from './loadScore'

const ScorePage = lazy(loadScore)

// Reading's Stage (PIANO.md §6.8): the page and nothing else to look at — no
// on-screen keyboard, on purpose. Once played, its grade and what went wrong.
export function ReadingStage({ onEnd }: { onEnd: () => void }) {
  const session = useReading((s) => s.session)
  const length = useReading(pagesToRead)
  const vanish = useReading((s) => s.vanish)
  const inRoutine = useReading((s) => s.inRoutine)
  const unmarked = useReading((s) => s.unmarked) && session?.finding === false
  // A beat to keep, a last chord to wait for on a page that reads on, or a
  // graded one to see the hands come off.
  const ticking =
    session !== null &&
    (session.graded === null
      ? session.clock !== null || unmarked
      : !session.armed)
  useEffect(() => {
    if (!ticking) return
    let frame = requestAnimationFrame(function run() {
      readingStore.getState().tick()
      frame = requestAnimationFrame(run)
    })
    return () => cancelAnimationFrame(frame)
  }, [ticking])

  if (session === null) return null
  const { finding, page, spots, follow, graded, done } = session
  const total = finding ? PLACEMENT_PAGES : length
  const read = finding && graded !== null ? done + 1 : done
  const share = total === null ? 1 : read / total
  // Two bars to a line where four would be too small to read.
  const narrow = window.innerWidth < 720

  return (
    <main className="flex min-h-screen flex-col bg-surface text-ink">
      <header className="flex items-center gap-3.5 px-6 py-4">
        <span className="font-semibold text-ink-soft">
          📖 {finding ? 'Finding your level' : `Reading · level ${page.level}`}
        </span>
        {/* The routine's own bar has its minutes (§6.13). */}
        {inRoutine ? (
          <span className="flex-1" />
        ) : (
          <>
            <div className="h-3 flex-1 overflow-hidden rounded-full bg-track">
              <div
                className={cx(
                  'h-full rounded-full',
                  total === null ? 'bg-info' : 'bg-primary',
                )}
                style={{ width: `${100 * share}%` }}
              />
            </div>
            <span className="text-sm font-semibold tabular-nums text-ink-muted">
              {total === null ? read : `${read} / ${total}`}
            </span>
          </>
        )}
        <RaisedButton variant="outline" size="sm" onClick={onEnd}>
          End
        </RaisedButton>
      </header>

      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-4 pb-6 sm:px-6">
        <div className="w-full max-w-[1400px] overflow-hidden rounded-[14px] bg-slate-100 shadow-hard-lg">
          <div className="px-1 sm:px-5">
            <Suspense fallback={<div className="h-[420px]" />}>
              <ScorePage
                score={page.score}
                spots={spots}
                follow={follow}
                result={graded?.result ?? null}
                gone={vanish && !finding ? barsEntered(session) : 0}
                marked={!unmarked}
                minWidth={narrow ? 580 : undefined}
                barsPerSystem={narrow ? 2 : undefined}
              />
            </Suspense>
          </div>
        </div>

        {/* One height for both, so the page never moves. */}
        <div className="flex min-h-[88px] w-full max-w-[1400px] items-center justify-center">
          {graded === null ? (
            <Playing session={session} unmarked={unmarked} />
          ) : finding ? (
            <Found last={done + 1 >= PLACEMENT_PAGES} />
          ) : (
            <Grade graded={graded} session={session} />
          )}
        </div>
      </div>
    </main>
  )
}

function Playing({
  session,
  unmarked,
}: {
  session: ReadingSession
  unmarked: boolean
}) {
  const tooHard = useReading((s) => s.tooHard)
  const gradeNow = useReading((s) => s.gradeNow)
  const { page, spots, follow, clock, finding, go } = session
  if (clock !== null) return <Clock clock={clock} go={go} />
  const spot = spots[follow.position]
  const [stray] = follow.wrong
  return (
    <div className="flex flex-wrap items-center justify-center gap-4">
      {stray !== undefined && spot !== undefined ? (
        <p
          role="status"
          className="rounded-full border-2 border-danger/50 bg-danger-tint px-5 py-2.5 font-extrabold text-danger"
        >
          ✕ {strayText(stray, spot, page.score.signature)}
        </p>
      ) : (
        follow.position === 0 && (
          <p className="text-[15px] text-ink-muted">
            {go === 2
              ? 'One more go at the same page.'
              : 'Look it over first. The clock starts with your first note.'}
            {unmarked && ' If you slip, read on: it doesn’t wait.'}
          </p>
        )
      )}
      {unmarked && follow.position > 0 && (
        <RaisedButton variant="outline" size="sm" onClick={gradeNow}>
          Grade it now
        </RaisedButton>
      )}
      {finding && (
        <RaisedButton variant="outline" size="sm" onClick={tooHard}>
          Too hard, skip it
        </RaisedButton>
      )}
    </div>
  )
}

function Clock({ clock, go }: { clock: BeatClock; go: 1 | 2 }) {
  if (clock.phase === 'playing') return null
  if (clock.phase === 'counting') return <CountNumber count={clock.count} />
  return (
    <p className="text-[15px] text-ink-muted">
      {go === 2 ? 'One more go at the same page. ' : 'Look it over first. '}
      Any key starts the count, one bar, and then it doesn’t wait.
    </p>
  )
}

function Found({ last }: { last: boolean }) {
  const next = useReading((s) => s.next)
  return (
    <RaisedButton variant="primary" size="lg" onClick={next}>
      {last ? 'See your level' : 'Next page'} ▶<AnyKey />
    </RaisedButton>
  )
}

// Shown only once a key does go on.
function AnyKey() {
  const armed = useReading((s) => s.session?.armed === true)
  return (
    <span
      className={cx(
        'text-sm font-semibold transition-opacity',
        !armed && 'opacity-0',
      )}
      aria-hidden={!armed}
    >
      any key
    </span>
  )
}

function Grade({
  graded,
  session,
}: {
  graded: GradedPage
  session: ReadingSession
}) {
  const next = useReading((s) => s.next)
  const skipGo = useReading((s) => s.skipGo)
  const listen = useReading((s) => s.listen)
  const again = useReading((s) => s.again)
  const length = useReading(pagesToRead)
  const last = length !== null && session.done >= length
  const { page, clock, go, first } = session
  const { tally } = graded.result
  const pace = paceOf(tally)
  const beat = page.score.time.beatValue === 8 ? '♩.' : '♩'
  const goAgain = again && go === 1
  const onward = last ? 'See the report' : 'Next page'
  return (
    <div
      role="status"
      className="flex w-full flex-wrap items-center gap-x-7 gap-y-3"
    >
      {first !== null && <FirstGo first={first} />}
      <div
        className={cx(
          'flex h-[76px] w-[76px] flex-none items-center justify-center rounded-[20px] border-[3px] text-4xl font-extrabold',
          gradeRing(graded.grade),
        )}
      >
        {graded.grade}
      </div>
      {notesShare(tally) !== null && (
        <Figure
          value={`${tally.right} of ${tally.spots}`}
          label="notes right"
        />
      )}
      {tally.timed > 0 && (
        <Figure
          value={`${tally.inRhythm} of ${tally.timed}`}
          label={clock === null ? 'in rhythm' : 'on the beat'}
        />
      )}
      {pace !== null && (
        <Figure value={`${beat} = ${Math.round(pace)}`} label="your pace" />
      )}
      <RaisedButton onClick={listen}>🔊 Listen</RaisedButton>
      <span className="flex-1" />
      {goAgain && (
        <RaisedButton variant="outline" onClick={skipGo}>
          {onward}
        </RaisedButton>
      )}
      <RaisedButton variant="primary" size="lg" onClick={next}>
        {goAgain ? 'One more go' : onward} ▶<AnyKey />
      </RaisedButton>
    </div>
  )
}

// What the first go came to, beside the second's.
function FirstGo({ first }: { first: GradedPage }) {
  const { tally } = first.result
  return (
    <div className="border-r-2 border-card-border pr-7 text-ink-soft">
      <div className="text-2xl font-extrabold">
        <span className={gradeText(first.grade)}>{first.grade}</span>{' '}
        <span className="tabular-nums">
          {tally.right} of {tally.spots}
        </span>
      </div>
      <div className="text-[15px] text-ink-muted">first go, the one saved</div>
    </div>
  )
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div className="text-2xl font-extrabold tabular-nums">{value}</div>
      <div className="text-[15px] text-ink-muted">{label}</div>
    </div>
  )
}
