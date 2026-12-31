import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react'
import {
  Card,
  Chip,
  RaisedButton,
  SectionLabel,
  Stepper,
  Toggle,
} from '../../shared/ui/ui'
import { generatePage, READING_LEVELS, readingLevel } from '../practice/reading'
import {
  MAX_READING_TEMPO,
  MIN_READING_TEMPO,
  READING_LENGTHS,
  READING_TEMPO_STEP,
} from '../storage'
import { useReading } from '../store/readingStore'
import { loadScore } from './loadScore'

const ScorePage = lazy(loadScore)

// Home's Reading tab (PIANO.md §7.1): the level with a sample of it, the four
// switches, how many pages, and Start. There is no session sheet: this is all
// there is to choose. Without a level yet, finding one is what it shows.
export function ReadingHome({
  onStart,
  onFindLevel,
  onProgress,
}: {
  onStart: () => void
  onFindLevel: () => void
  onProgress: () => void
}) {
  const level = useReading((s) => s.level)
  const length = useReading((s) => s.length)
  const choose = useReading((s) => s.choose)
  const [picking, setPicking] = useState(false)

  if (level === null || picking) {
    return (
      <LevelPicker
        level={level}
        onFind={onFindLevel}
        onPick={(next) => {
          choose({ level: next })
          setPicking(false)
        }}
        onClose={level === null ? null : () => setPicking(false)}
      />
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-3.5 p-5">
        <SectionLabel>Continue</SectionLabel>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
          <span className="text-4xl font-extrabold leading-none">
            Level {level}
          </span>
          <RaisedButton
            variant="outline"
            size="sm"
            className="border-card-border"
            onClick={() => setPicking(true)}
          >
            Change ▾
          </RaisedButton>
          <span className="text-[15px] text-ink-soft">
            {readingLevel(level).adds}
          </span>
        </div>
        <Sample level={level} />
        <Switches />
        <div className="flex flex-wrap items-center gap-2.5">
          {READING_LENGTHS.map((pages) => (
            <Chip
              key={String(pages)}
              selected={length === pages}
              aria-pressed={length === pages}
              onClick={() => choose({ length: pages })}
              className="px-4 py-2.5 text-base sm:px-5"
            >
              {pages ?? '∞'}
            </Chip>
          ))}
          <span className="text-[15px] font-semibold text-ink-soft">
            new pages
          </span>
          <RaisedButton
            variant="primary"
            size="lg"
            className="w-full sm:ml-2 sm:w-auto sm:flex-1"
            onClick={onStart}
          >
            Start reading ▶
          </RaisedButton>
        </div>
      </Card>
      <RaisedButton
        variant="raised"
        className="justify-start gap-3 px-5 py-4 text-[17px] font-extrabold text-ink"
        onClick={onProgress}
      >
        📈 Progress
        <span className="ml-auto text-ink-muted">→</span>
      </RaisedButton>
    </div>
  )
}

function Switches() {
  const vanish = useReading((s) => s.vanish)
  const beat = useReading((s) => s.beat)
  const again = useReading((s) => s.again)
  const unmarked = useReading((s) => s.unmarked)
  const tempo = useReading((s) => s.tempo)
  const choose = useReading((s) => s.choose)
  const step = (by: number) => choose({ tempo: tempo + by })
  return (
    <div className="flex flex-col gap-2.5">
      <SwitchRow
        label="Bars vanish"
        note="each bar goes as you enter it"
        on={vanish}
        onChange={(next) => choose({ vanish: next })}
      />
      <SwitchRow
        label="No marks"
        note="no blue bar, and mistakes show only at the end"
        on={unmarked}
        onChange={(next) => choose({ unmarked: next })}
      />
      <SwitchRow
        label="Keep the beat"
        note="a metronome that doesn’t wait"
        on={beat}
        onChange={(next) => choose({ beat: next })}
      >
        {beat && (
          <Stepper
            label="tempo"
            value={`♩ = ${tempo}`}
            onDecrement={() => step(-READING_TEMPO_STEP)}
            onIncrement={() => step(READING_TEMPO_STEP)}
            decDisabled={tempo <= MIN_READING_TEMPO}
            incDisabled={tempo >= MAX_READING_TEMPO}
          />
        )}
      </SwitchRow>
      <SwitchRow
        label="One more go"
        note="read each page twice; the first one counts"
        on={again}
        onChange={(next) => choose({ again: next })}
      />
    </div>
  )
}

function SwitchRow({
  label,
  note,
  on,
  onChange,
  children,
}: {
  label: string
  note: string
  on: boolean
  onChange: (next: boolean) => void
  children?: ReactNode
}) {
  return (
    <div className="flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1.5">
      <Toggle checked={on} onChange={onChange} aria-label={label} />
      <span className="font-extrabold">{label}</span>
      <span className="text-[15px] text-ink-muted">{note}</span>
      {children}
    </div>
  )
}

function LevelPicker({
  level,
  onFind,
  onPick,
  onClose,
}: {
  level: number | null
  onFind: () => void
  onPick: (level: number) => void
  onClose: (() => void) | null
}) {
  const [looking, setLooking] = useState(level ?? 1)
  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-3 p-6">
        <div className="flex items-center gap-3">
          <span className="flex-1 text-3xl font-extrabold">Find my level</span>
          {onClose !== null && (
            <RaisedButton variant="outline" size="sm" onClick={onClose}>
              Cancel
            </RaisedButton>
          )}
        </div>
        <span className="text-[15px] text-ink-soft">
          Five short pages, not graded. Each one is harder or easier, depending
          on how the last one went.
        </span>
        <RaisedButton
          variant="primary"
          size="lg"
          className="w-full"
          onClick={onFind}
        >
          Find my level ▶
        </RaisedButton>
      </Card>
      <Card className="flex flex-col gap-4 p-6">
        <SectionLabel>Or pick the hardest one you can read</SectionLabel>
        <div
          role="radiogroup"
          aria-label="Reading level"
          className="grid grid-cols-5 gap-2 sm:grid-cols-10"
        >
          {READING_LEVELS.map((spec) => (
            <Chip
              key={spec.level}
              role="radio"
              aria-checked={looking === spec.level}
              selected={looking === spec.level}
              onClick={() => setLooking(spec.level)}
              className="justify-center py-2 text-base"
            >
              {spec.level}
            </Chip>
          ))}
        </div>
        <Sample level={looking} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[15px] text-ink-soft">
            {readingLevel(looking).adds}
          </span>
          <RaisedButton onClick={() => onPick(looking)}>
            Read at level {looking}
          </RaisedButton>
        </div>
      </Card>
    </div>
  )
}

// One fixed page's opening per level, so a level always looks the same here.
// It is never dealt: a session's seeds are random.
const SAMPLE_BARS = 2
const SAMPLE_SEED = 7

export function Sample({ level }: { level: number }) {
  const score = useMemo(() => {
    const page = generatePage(level, SAMPLE_SEED).score
    return { ...page, bars: page.bars.slice(0, SAMPLE_BARS) }
  }, [level])
  return (
    <div className="min-h-[150px] overflow-x-auto rounded-[14px] bg-slate-100 px-3 shadow-inner">
      <div className="mx-auto min-w-[460px] max-w-[560px]">
        <Suspense fallback={null}>
          <ScorePage score={score} minWidth={760} barsPerSystem={SAMPLE_BARS} />
        </Suspense>
      </div>
    </div>
  )
}
