import { useEffect, useRef, useState } from 'react'
import { allDays, useApp } from '../../shared/appStore'
import { computeStreak, localDateKey, minutesOn } from '../../shared/days'
import { cx } from '../../shared/ui/cx'
import { Card, RaisedButton, SectionLabel } from '../../shared/ui/ui'
import {
  answerGrade,
  openItems,
  type MixUp,
  type QuizItem,
} from '../practice/quiz'
import { useQuiz } from '../store/quizStore'
import { goalLine } from './goalLine'
import { gradeText } from './grades'

// The end of a run (PIANO.md §6.12): the score, what opened, the two answers
// taken for each other most, and how every answer of the topic stands.
export function QuizReport({
  onGoAgain,
  onHome,
}: {
  onGoAgain: () => void
  onHome: () => void
}) {
  const report = useQuiz((s) => s.report)
  // Focused without scrolling to it: on a short phone the score would be out of
  // sight.
  const goAgain = useRef<HTMLDivElement>(null)
  useEffect(
    () =>
      goAgain.current?.querySelector('button')?.focus({ preventScroll: true }),
    [],
  )
  const goalMinutes = useApp((s) => s.goalMinutes)
  const [{ days, todayKey }] = useState(() => ({
    days: allDays(),
    todayKey: localDateKey(new Date()),
  }))
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onHome()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onHome])
  if (report === null) return null
  const { topic, right, total, opened, mixUp } = report
  return (
    <div className="flex flex-1 flex-col justify-center gap-4">
      <div>
        <SectionLabel>{topic.name}</SectionLabel>
        <h1 className="text-3xl font-extrabold tracking-tight">
          {right} of {total} right
        </h1>
      </div>

      {opened.length > 0 && (
        <Card className="border-info-border bg-info-tint px-4 py-3 text-info-light">
          <b>Now open:</b> {opened.map(({ name }) => unbroken(name)).join(', ')}
        </Card>
      )}
      {mixUp !== null && <MixedUp mixUp={mixUp} />}
      <Answers opened={opened} />

      <p className="text-[15px] font-extrabold text-info-light">
        {goalLine(
          minutesOn(days, todayKey),
          goalMinutes,
          computeStreak(days, goalMinutes, todayKey),
        )}
      </p>
      <div ref={goAgain} className="flex gap-3">
        <RaisedButton
          variant="primary"
          size="lg"
          className="flex-1"
          onClick={onGoAgain}
        >
          Go again ▶
        </RaisedButton>
        <RaisedButton variant="outline" size="lg" onClick={onHome}>
          Home
        </RaisedButton>
      </div>
    </div>
  )
}

// A name stays on one line.
const unbroken = (name: string) => name.replaceAll(' ', '\u00a0')

const timesText = (times: number) =>
  times === 1 ? '' : times === 2 ? ', twice' : `, ${times} times`

function MixedUp({ mixUp: { item, tapped, times } }: { mixUp: MixUp }) {
  return (
    <Card className="flex flex-col px-4 py-3">
      <b>You mixed up</b>
      <span className="text-ink-soft">
        {item.name} with {tapped}
        {timesText(times)}
      </span>
      <span className="text-sm text-ink-muted">{item.rule}</span>
    </Card>
  )
}

// Every open answer with its grade, and how many are still to come.
function Answers({ opened }: { opened: readonly QuizItem[] }) {
  const topic = useQuiz((s) => s.report?.topic)
  const record = useQuiz((s) => s.record)
  if (topic === undefined) return null
  const answers = record[topic.id] ?? {}
  const open = openItems(topic, answers)
  const locked = topic.items.length - open.length
  return (
    <div className="flex flex-col gap-2">
      <ul className="grid grid-cols-5 gap-1.5 text-center">
        {open.map((item) => {
          const grade = answerGrade(answers[item.id])
          const isNew = grade === null && opened.includes(item)
          return (
            <li
              key={item.id}
              className={cx(
                'flex flex-col rounded-xl border-2 py-1',
                isNew
                  ? 'border-info-border bg-info-tint'
                  : 'border-card-border bg-card',
              )}
            >
              <span className="font-extrabold">{item.short}</span>
              <span
                className={cx(
                  'text-sm font-bold',
                  isNew ? 'text-info-light' : gradeText(grade ?? 'pending'),
                )}
              >
                {grade ?? (isNew ? 'new' : '—')}
              </span>
            </li>
          )
        })}
      </ul>
      {locked > 0 && (
        <p className="text-sm text-ink-muted">
          🔒 {locked} more to open. Three right in a row opens the next.
        </p>
      )}
    </div>
  )
}
