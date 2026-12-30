import { lazy, Suspense, useEffect } from 'react'
import { cx } from '../../shared/ui/cx'
import { RaisedButton } from '../../shared/ui/ui'
import { openLabels, RUN_LENGTH, type QuizItem } from '../practice/quiz'
import { useQuiz, type QuizSession } from '../store/quizStore'
import { loadStaff } from './loadStaff'

const SignatureStaffView = lazy(() =>
  loadStaff().then((m) => ({ default: m.SignatureStaffView })),
)

// How long a right answer stays before the next question.
const RIGHT_MS = 1_200

// A run through a topic (PIANO.md §6.12): what is asked on top, and under it,
// in reach of the thumb, a pad whose buttons never move.
export function QuizStage({ onEnd }: { onEnd: () => void }) {
  const session = useQuiz((s) => s.session)
  const next = useQuiz((s) => s.next)
  const right = session?.phase === 'right'
  useEffect(() => {
    if (!right) return
    const timer = setTimeout(next, RIGHT_MS)
    return () => clearTimeout(timer)
  }, [right, next])
  if (session === null) return null
  const { phase, done, topic } = session
  const count = Math.min(
    RUN_LENGTH,
    done + (phase === 'new' || phase === 'asking' ? 1 : 0),
  )
  return (
    <div className="flex min-h-full flex-1 flex-col gap-3">
      <header className="flex items-center justify-between gap-3">
        <RaisedButton variant="outline" size="sm" onClick={onEnd}>
          Quit
        </RaisedButton>
        <span className="font-semibold text-ink-soft">{topic.name}</span>
        <span className="min-w-14 text-right font-bold text-ink-soft tabular-nums">
          {count} / {RUN_LENGTH}
        </span>
      </header>
      {phase === 'new' ? (
        <NewAnswer item={session.item} />
      ) : (
        <Question session={session} />
      )}
    </div>
  )
}

function Staff({ item }: { item: QuizItem }) {
  return (
    <Suspense
      fallback={<div className="h-[130px] w-full rounded-lg bg-slate-100" />}
    >
      <SignatureStaffView fifths={item.fifths} />
    </Suspense>
  )
}

// An answer that just opened, before it is ever asked.
function NewAnswer({ item }: { item: QuizItem }) {
  const gotIt = useQuiz((s) => s.gotIt)
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <span className="text-lg font-extrabold text-info-light">New</span>
        <h1 className="text-5xl font-extrabold tracking-tight">{item.name}</h1>
        <Staff item={item} />
        <p className="text-lg text-ink-soft">{item.rule}</p>
      </div>
      {/* Its own for each new answer, so that Enter goes on from every one. */}
      <RaisedButton
        key={item.id}
        autoFocus
        variant="primary"
        size="lg"
        onClick={gotIt}
      >
        Got it
      </RaisedButton>
    </>
  )
}

function Question({ session }: { session: QuizSession }) {
  const next = useQuiz((s) => s.next)
  const { item, phase, tapped } = session
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <Staff item={item} />
        <div
          role="status"
          className="flex min-h-24 flex-col items-center justify-center gap-1"
        >
          {phase === 'asking' && (
            <span className="text-xl font-bold text-ink-soft">{item.ask}</span>
          )}
          {phase === 'right' && (
            <span className="text-3xl font-extrabold text-primary-light">
              ✓ {item.name}
            </span>
          )}
          {phase === 'wrong' && (
            <>
              <span className="text-2xl font-extrabold">
                <span className="text-danger">✗ {tapped}</span> · it is{' '}
                {item.name}
              </span>
              <span className="text-[17px] text-ink-soft">{item.rule}</span>
            </>
          )}
        </div>
      </div>
      <Pad session={session} />
      {/* Its room is always there, so the pad above never moves. */}
      <div className="h-[60px]">
        {phase === 'wrong' && (
          <RaisedButton
            autoFocus
            variant="primary"
            size="lg"
            className="w-full"
            onClick={next}
          >
            Next
          </RaisedButton>
        )}
      </div>
    </>
  )
}

function Pad({
  session: { topic, item, phase, tapped },
}: {
  session: QuizSession
}) {
  const record = useQuiz((s) => s.record[topic.id])
  const answer = useQuiz((s) => s.answer)
  const open = openLabels(topic, record ?? {})
  return (
    <div
      className="grid touch-manipulation gap-1.5 select-none"
      style={{
        gridTemplateColumns: `repeat(${topic.columns}, minmax(0, 1fr))`,
      }}
    >
      {topic.pad.map((label, i) => {
        // The pad is the same for every question, so a place is its key.
        if (label === null) return <span key={i} aria-hidden />
        const isRight = phase !== 'asking' && label === item.answer
        const isWrong = phase === 'wrong' && label === tapped
        return (
          <button
            key={i}
            type="button"
            disabled={phase !== 'asking' || !open.has(label)}
            onClick={() => answer(label)}
            className={cx(
              'relative flex h-[clamp(2.75rem,7dvh,3.5rem)] items-center justify-center rounded-xl border-2 text-lg font-extrabold transition-transform active:translate-y-[2px]',
              isRight && 'border-primary bg-primary-tint text-primary-light',
              isWrong && 'border-danger bg-danger-tint text-danger',
              !isRight &&
                !isWrong &&
                (open.has(label)
                  ? 'border-card-border bg-card shadow-hard-sm'
                  : 'border-dashed border-muted-border text-ink-faint'),
            )}
          >
            {(isRight || isWrong) && (
              <span aria-hidden className="absolute top-0 right-1 text-xs">
                {isRight ? '✓' : '✗'}
              </span>
            )}
            {label}
          </button>
        )
      })}
    </div>
  )
}
