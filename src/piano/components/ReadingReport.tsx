import { useEffect, useState } from 'react'
import { allDays, useApp } from '../../shared/appStore'
import { computeStreak, localDateKey, minutesOn } from '../../shared/days'
import { cx } from '../../shared/ui/cx'
import { Card, RaisedButton, SectionLabel } from '../../shared/ui/ui'
import type { ComboGrade } from '../practice'
import {
  notesShare,
  paceOf,
  readingLevel,
  rhythmShare,
  type ReadingTally,
} from '../practice/reading'
import { useReading } from '../store/readingStore'
import { goalLine } from './goalLine'
import { gradeRing } from './grades'
import { HardToRead } from './HardToRead'
import { Sample } from './ReadingHome'

// The end of a reading session (PIANO.md §7.4), in the other Reports' layout —
// and of finding a level, which only has the level to say.

const HEADLINE: Record<ComboGrade, string> = {
  S: 'Flawless reading!',
  A: 'Great reading!',
  B: 'Nice reading!',
  C: 'Good work — keep going',
  D: 'Every page counts',
  F: 'Tough pages — come back at them',
}

export function ReadingReport({
  onGoAgain,
  onHome,
  inRoutine = false,
}: {
  onGoAgain: () => void
  onHome: () => void
  inRoutine?: boolean // as on ReportView
}) {
  const report = useReading((s) => s.report)
  const found = useReading((s) => s.found)
  const picked = useReading((s) => s.level)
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

  if (found !== null) {
    return <LevelFound level={found} onStart={onGoAgain} onHome={onHome} />
  }
  if (report === null) return null
  const { tally, grade, level, baseline, hard, lifetimePages } = report
  const pace = paceOf(tally)
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface p-8 text-ink">
      <div className="flex w-full max-w-xl flex-col gap-4">
        <div className="flex items-center gap-4">
          <div className="flex flex-1 flex-col gap-1">
            <span className="text-3xl font-extrabold tracking-tight">
              {HEADLINE[grade]} <span className="text-info">✦</span>
            </span>
            <span className="text-[15px] text-ink-muted">Level {level}</span>
          </div>
          <div className="flex flex-col items-center gap-1">
            <div
              className={cx(
                'flex h-[74px] w-[74px] items-center justify-center rounded-full border-[3px] text-3xl font-extrabold',
                gradeRing(grade),
              )}
            >
              {grade}
            </div>
            <SectionLabel className="text-[11px]">Session grade</SectionLabel>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Stat
            label="Notes right"
            value={percent(notesShare(tally))}
            delta={points(notesShare, tally, baseline)}
          />
          <Stat
            label="In rhythm"
            value={percent(rhythmShare(tally))}
            delta={points(rhythmShare, tally, baseline)}
          />
          <Stat
            label="Beats a minute"
            value={pace === null ? '—' : String(Math.round(pace))}
            delta={difference(pace, baseline && paceOf(baseline), '')}
          />
          <Stat
            label="Pages read"
            value={String(lifetimePages)}
            increment={`+${tally.pages}`}
          />
        </div>

        <Offer />

        {hard.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <SectionLabel>Hard to read lately</SectionLabel>
            <HardToRead skills={hard} />
            {picked === level && (
              <p className="text-[15px] text-ink-muted">
                Your next pages will have more of these.
              </p>
            )}
          </section>
        )}

        <p className="text-[15px] font-extrabold text-info-light">
          {goalLine(
            minutesOn(days, todayKey),
            goalMinutes,
            computeStreak(days, goalMinutes, todayKey),
          )}
        </p>

        <div className="flex gap-3">
          <RaisedButton
            autoFocus={!inRoutine}
            variant={inRoutine ? 'outline' : 'primary'}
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
    </main>
  )
}

// The move the last pages suggest. It asks: the level is the player's.
function Offer() {
  const report = useReading((s) => s.report)
  const level = useReading((s) => s.level)
  const takeOffer = useReading((s) => s.takeOffer)
  if (report === null || level === null) return null
  if (report.offer === null) {
    if (level === report.level) return null
    return (
      <p role="status" className="font-extrabold text-primary-light">
        ✓ Now at level {level}
      </p>
    )
  }
  const up = report.offer === 'up'
  const next = report.level + (up ? 1 : -1)
  return (
    <Card className="flex items-center gap-4 border-info/60 bg-info-tint px-[18px] py-3.5">
      <div className="flex-1">
        <div className="font-extrabold text-info-light">
          {up
            ? `⬆ Ready for level ${next}`
            : `⬇ Level ${next} may suit you better`}
        </div>
        <div className="text-[15px] text-ink-soft">
          {up
            ? `4 of your last 5 pages got a B or better. Next: ${readingLevel(next).adds}`
            : 'Most of your last 5 pages got a D or an F. Easier ones read faster.'}
        </div>
      </div>
      <RaisedButton onClick={takeOffer}>
        {up ? 'Move up' : 'Move down'}
      </RaisedButton>
    </Card>
  )
}

function LevelFound({
  level,
  onStart,
  onHome,
}: {
  level: number
  onStart: () => void
  onHome: () => void
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface p-8 text-ink">
      <div className="flex w-full max-w-2xl flex-col gap-4">
        <span className="text-3xl font-extrabold tracking-tight">
          Level {level} fits you <span className="text-info">✦</span>
        </span>
        <span className="text-[15px] text-ink-soft">
          {readingLevel(level).adds}. You can change it on Home whenever you
          like.
        </span>
        <Sample level={level} />
        <div className="flex gap-3">
          <RaisedButton
            autoFocus
            variant="primary"
            size="lg"
            className="flex-1"
            onClick={onStart}
          >
            Start reading ▶
          </RaisedButton>
          <RaisedButton variant="outline" size="lg" onClick={onHome}>
            Home
          </RaisedButton>
        </div>
      </div>
    </main>
  )
}

interface Delta {
  text: string
  good: boolean
}

// Against earlier days at the same level; left out where they round the same.
function difference(
  now: number | null,
  before: number | null,
  unit: string,
): Delta | null {
  if (now === null || before === null) return null
  const by = Math.round(now) - Math.round(before)
  if (by === 0) return null
  return { text: `${by > 0 ? '▲' : '▼'} ${Math.abs(by)}${unit}`, good: by > 0 }
}

function points(
  share: (tally: ReadingTally) => number | null,
  tally: ReadingTally,
  baseline: ReadingTally | null,
): Delta | null {
  const scaled = (of: ReadingTally | null) => {
    const value = of === null ? null : share(of)
    return value === null ? null : 100 * value
  }
  return difference(scaled(tally), scaled(baseline), '%')
}

const percent = (share: number | null) =>
  share === null ? '—' : `${Math.round(share * 100)}%`

function Stat({
  label,
  value,
  delta = null,
  increment,
}: {
  label: string
  value: string
  delta?: Delta | null
  increment?: string
}) {
  return (
    <Card className="px-[18px] py-3.5">
      <SectionLabel>{label}</SectionLabel>
      <div className="text-3xl font-extrabold">
        {value}
        {delta !== null && (
          <span
            title="against earlier days at this level"
            className={cx(
              'ml-2 text-base',
              delta.good ? 'text-primary-light' : 'text-danger',
            )}
          >
            {delta.text}
          </span>
        )}
        {increment && (
          <span className="ml-2 text-base text-primary-light">{increment}</span>
        )}
      </div>
    </Card>
  )
}
