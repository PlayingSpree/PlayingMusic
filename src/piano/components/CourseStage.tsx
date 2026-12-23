import { useEffect, useState, type ReactNode } from 'react'
import { allDays, useApp } from '../../shared/appStore'
import { computeStreak, localDateKey, minutesOn } from '../../shared/days'
import { cx } from '../../shared/ui/cx'
import { RaisedButton } from '../../shared/ui/ui'
import {
  cleanNeeded,
  courseChordLabel,
  DAYS_FOR_SOLID,
  getRhythm,
  isSolid,
  leftHandNote,
  rightHandNotes,
  TARGET_TEMPO,
  type CourseChord,
} from '../practice/course'
import {
  courseStore,
  useCourse,
  type CourseSession,
} from '../store/courseStore'
import { useMidi } from '../store/midiStore'
import { BeatGrid, GridLegend } from './BeatGrid'
import { ChordKeys } from './ChordKeys'
import { lessonLabel, slipText, tempoLabel } from './courseText'
import { goalLine } from './goalLine'

// Well within what the store gives the audio device ahead.
const MUSIC_MS = 40

type Of<P extends CourseSession['phase']> = Extract<CourseSession, { phase: P }>

// Course's Stage (PIANO.md §6.11): new chords one by one, a rhythm hand by hand,
// then the chart of a whole progression and how many bars of it were clean.
export function CourseStage({ onEnd }: { onEnd: () => void }) {
  const session = useCourse((s) => s.session)
  const phase = session?.phase
  const running = phase === 'learning' || phase === 'playing'
  useEffect(() => {
    if (!running) return
    let frame = requestAnimationFrame(function run() {
      courseStore.getState().tick()
      frame = requestAnimationFrame(run)
    })
    // A browser can stop drawing for seconds while everything else goes on, and
    // the music mustn't stop with it. A hidden page does stop.
    const timer = setInterval(() => {
      if (!document.hidden) courseStore.getState().tick()
    }, MUSIC_MS)
    return () => {
      cancelAnimationFrame(frame)
      clearInterval(timer)
    }
  }, [running])

  if (session === null) return null
  const { sitting } = session
  const teaching = session.phase === 'chords' || session.phase === 'learning'
  return (
    <main className="flex min-h-screen flex-col bg-surface text-ink">
      <header className="flex items-center gap-3 px-4 py-4 sm:px-6">
        <span className="min-w-0 flex-1 truncate font-semibold text-ink-soft">
          <b className="text-ink">{teaching ? 'New' : 'Play'}</b> ·{' '}
          {lessonLabel(sitting)}
        </span>
        <span className="flex-none font-semibold tabular-nums text-ink-soft">
          {tempoLabel(sitting.rhythm, session.beatsPerMinute)}
        </span>
        <RaisedButton variant="outline" size="sm" onClick={onEnd}>
          End
        </RaisedButton>
      </header>
      <div className="mx-auto flex w-full max-w-[900px] flex-1 flex-col items-center justify-center gap-5 px-4 pb-6">
        {session.phase === 'chords' && <NewChords session={session} />}
        {session.phase === 'learning' && <Learning session={session} />}
        {session.phase === 'ready' && <Ready session={session} />}
        {session.phase === 'playing' && <Playing session={session} />}
        {session.phase === 'done' && <Done session={session} onHome={onEnd} />}
      </div>
    </main>
  )
}

function PlayNow() {
  const playNow = useCourse((s) => s.playNow)
  return (
    <RaisedButton variant="outline" size="sm" onClick={playNow}>
      Skip to Play ▶
    </RaisedButton>
  )
}

function Keys({ chord, wrong }: { chord: CourseChord; wrong?: number[] }) {
  const held = useMidi((s) => s.heldNotes)
  const name = courseChordLabel(chord)
  return (
    <ChordKeys
      left={[leftHandNote(chord)]}
      right={rightHandNotes(chord)}
      held={held}
      wrong={new Set(wrong)}
      label={`${name} on the keyboard, L for the left hand and R for the right`}
    />
  )
}

function NewChords({ session }: { session: Of<'chords'> }) {
  const { chords, index, wrong } = session
  const chord = chords[index]
  if (chord === undefined) return null
  return (
    <>
      <span className="font-semibold text-ink-muted">
        New chord {index + 1} of {chords.length}
      </span>
      <span className="text-7xl font-extrabold tracking-tight">
        {courseChordLabel(chord)}
      </span>
      <Keys chord={chord} wrong={[...wrong]} />
      <p role="status" className="min-h-12 text-center text-ink-soft">
        {wrong.length > 0 ? (
          <b className="text-danger">✕ Not in this chord</b>
        ) : (
          'Play both hands together. Any inversion is right, and any octave.'
        )}
      </p>
      <PlayNow />
    </>
  )
}

function Learning({ session }: { session: Of<'learning'> }) {
  const { position, next, step, target, coming, lastBar } = session
  const { bar, count, marks } = position
  const { chords, meter } = bar
  const chord =
    chords[Math.floor((Math.max(0, count) * chords.length) / meter.counts)]
  const after = next?.chords[0]
  const isNew =
    chord && after && courseChordLabel(after) !== courseChordLabel(chord)
  const [title, note] = {
    none: ['Listen', 'Both hands, two bars. Then the right hand is yours.'],
    right: ['Right hand', 'The app plays the left.'],
    both: ['Both hands', 'All yours.'],
  }[bar.part] as [string, string]
  const needed = cleanNeeded(step, target)
  return (
    <>
      <div className="flex w-full items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            {title}
          </h1>
          <p className="text-ink-soft">{note}</p>
        </div>
        <div className="text-right">
          <span className="text-4xl font-extrabold tracking-tight sm:text-5xl">
            {chord && courseChordLabel(chord)}
          </span>
          <p className="min-h-6 text-ink-soft">
            {isNew && `next ${courseChordLabel(after)}`}
          </p>
        </div>
      </div>
      <BeatGrid position={position} />
      <GridLegend marks={marks} />
      <div
        role="status"
        className="flex min-h-[76px] w-full flex-col items-center gap-1 text-center"
      >
        <span
          className={cx(
            'font-extrabold',
            coming === null ? 'text-ink-soft' : 'text-info-light',
          )}
        >
          {coming === null ? (
            <Pips clean={step.clean} needed={needed} />
          ) : (
            `Coming up: ${comingText(bar, coming)}`
          )}
        </span>
        <LastBar lastBar={lastBar} />
      </div>
      {chord && <Keys chord={chord} />}
      <PlayNow />
    </>
  )
}

function comingText(
  now: Of<'learning'>['position']['bar'],
  coming: Of<'learning'>['position']['bar'],
): string {
  const { part, beatsPerMinute } = coming
  if (part !== now.part) {
    if (part === 'both') return 'both hands'
    return now.part === 'both' ? 'the app takes the left hand' : 'your turn'
  }
  const by = Math.abs(beatsPerMinute - now.beatsPerMinute)
  return `${by} ${beatsPerMinute > now.beatsPerMinute ? 'faster' : 'slower'}`
}

// Clean bars in a row, out of what the step takes.
function Pips({ clean, needed }: { clean: number; needed: number }) {
  const full = Math.min(clean, needed)
  return (
    <>
      <span aria-hidden className="mr-2.5 inline-flex gap-1.5 align-middle">
        {Array.from({ length: needed }, (_, i) => (
          <span
            key={i}
            className={cx(
              'h-3 w-3 rounded-full border-2',
              i < full ? 'border-primary bg-primary' : 'border-ink-muted',
            )}
          />
        ))}
      </span>
      {full} of {needed} clean bars
    </>
  )
}

const MOST_SLIPS = 2

function LastBar({ lastBar }: { lastBar: Of<'learning'>['lastBar'] }) {
  if (lastBar === null || lastBar.part === 'none') return null
  const { verdict, part } = lastBar
  if (part === 'right' ? verdict.right : verdict.both) {
    return <span className="text-primary-light">✓ Last bar clean</span>
  }
  const slips = verdict.slips.filter(
    ({ hand }) => part === 'both' || hand !== 'lh',
  )
  const more = slips.length - MOST_SLIPS
  return (
    <span className="text-danger">
      ✕ Last bar: {slips.slice(0, MOST_SLIPS).map(slipText).join(', ')}
      {more > 0 && `, and ${more} more`}
    </span>
  )
}

function PieceTitle({
  session,
  children,
}: {
  session: CourseSession
  children?: ReactNode
}) {
  const { piece, rhythm } = session.sitting
  return (
    <div className="flex w-full items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          {piece.name} in {piece.key}
        </h1>
        <p className="text-ink-soft">{getRhythm(rhythm).name}</p>
      </div>
      {children}
    </div>
  )
}

function Ready({ session }: { session: Of<'ready'> }) {
  const countIn = useCourse((s) => s.countIn)
  const { bars } = session.sitting.piece
  return (
    <>
      <PieceTitle session={session} />
      <Chart bars={bars} at={null} results={[]} />
      <p className="text-center text-ink-soft">
        Any key starts the count, one bar, and then it doesn’t stop. If you
        slip, join back in anywhere.
      </p>
      <RaisedButton variant="primary" size="lg" onClick={countIn}>
        Start ▶
      </RaisedButton>
    </>
  )
}

function Playing({ session }: { session: Of<'playing'> }) {
  const { bar, count, results, sitting } = session
  return (
    <>
      <PieceTitle session={session}>
        {/* The beat, for playing with the sound off. */}
        <span
          key={`${bar}:${count}`}
          className={cx(
            'text-6xl font-extrabold leading-none tabular-nums [animation:beat-pulse_200ms_ease-out]',
            bar < 0 ? 'text-info' : 'text-ink-muted',
          )}
        >
          {count < 0 ? '' : count + 1}
        </span>
      </PieceTitle>
      <Chart bars={sitting.piece.bars} at={bar} results={results} />
      <p role="status" className="min-h-6 text-ink-soft">
        {bar < 0 && 'One bar to count in.'}
      </p>
    </>
  )
}

// The chords, four bars to a line, as on a chart.
function Chart({
  bars,
  at,
  results,
}: {
  bars: readonly (readonly CourseChord[])[]
  at: number | null
  results: readonly (boolean | null)[]
}) {
  return (
    <ol className="grid w-full grid-cols-4 gap-1.5 sm:gap-2.5">
      {bars.map((chords, i) => {
        const result = results[i] ?? null
        const here = i === at
        return (
          <li
            key={i}
            aria-current={here || undefined}
            className={cx(
              'relative flex h-16 items-center justify-around rounded-xl border-2 px-1 font-extrabold sm:h-20',
              chords.length > 1
                ? 'text-base sm:text-2xl'
                : 'text-xl sm:text-3xl',
              here
                ? 'border-ink bg-ink text-surface'
                : result === false
                  ? 'border-danger bg-danger-tint'
                  : 'border-card-border bg-card',
            )}
          >
            {chords.map((chord, c) => (
              <span key={c}>{courseChordLabel(chord)}</span>
            ))}
            {result !== null && (
              <span
                className={cx(
                  'absolute right-1.5 top-0.5 text-sm',
                  result ? 'text-primary-light' : 'text-danger',
                )}
              >
                {result ? '✓' : '✕'}
                <span className="sr-only">{result ? 'clean' : 'slipped'}</span>
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

function Done({
  session,
  onHome,
}: {
  session: Of<'done'>
  onHome: () => void
}) {
  const onceMore = useCourse((s) => s.onceMore)
  const goalMinutes = useApp((s) => s.goalMinutes)
  const [days] = useState(allDays)
  const [todayKey] = useState(() => localDateKey(new Date()))
  const { score, results, sitting } = session
  return (
    <>
      <PieceTitle session={session} />
      <Chart bars={sitting.piece.bars} at={null} results={results} />
      <div
        role="status"
        className="flex flex-col items-center gap-1 text-center"
      >
        <span className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          {score.clean} of {score.bars} bars clean
        </span>
        <NextStep session={session} />
        <span className="text-ink-muted">
          {goalLine(
            minutesOn(days, todayKey),
            goalMinutes,
            computeStreak(days, goalMinutes, todayKey),
          )}
        </span>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <RaisedButton variant="primary" size="lg" onClick={onceMore}>
          Once more ▶
        </RaisedButton>
        <RaisedButton variant="outline" size="lg" onClick={onHome}>
          Home
        </RaisedButton>
      </div>
    </>
  )
}

function NextStep({ session }: { session: Of<'done'> }) {
  const record = useCourse((s) => s.record)
  const { sitting, score, nextTempo, upToSpeed } = session
  const { lesson, rhythm } = sitting
  const target = TARGET_TEMPO[rhythm]
  const days = record.solidDays[lesson.id]?.length ?? 0
  const text = (() => {
    if (upToSpeed && isSolid(record, lesson.id)) {
      return `★ ${lesson.name} is solid.`
    }
    if (upToSpeed && days > 0) {
      return `Up to speed, on day ${days} of ${DAYS_FOR_SOLID}. Another day like this makes it solid.`
    }
    if (nextTempo > score.beatsPerMinute) {
      return `Next time ${tempoLabel(rhythm, nextTempo)}. The target is ${target}.`
    }
    return nextTempo < score.beatsPerMinute
      ? `Next time slower, ${tempoLabel(rhythm, nextTempo)}.`
      : 'Nine bars in ten makes a clean one.'
  })()
  return <span className="text-lg text-ink-soft">{text}</span>
}
