import { useEffect, useState, type ReactNode } from 'react'
import { allDays, useApp } from '../../shared/appStore'
import {
  computeStreak,
  daysBetween,
  localDateKey,
  minutesOn,
} from '../../shared/days'
import { cx } from '../../shared/ui/cx'
import { RaisedButton, Toggle } from '../../shared/ui/ui'
import {
  CLEAN_PASSES,
  cleanNeeded,
  courseChordLabel,
  courseChordName,
  DAYS_FOR_SOLID,
  getRhythm,
  isSolid,
  hasRightHand,
  keyRange,
  keysOf,
  leftHandNote,
  rightHandNotes,
  sameHand,
  SHAPE_RANGE,
  TARGET_TEMPO,
  type CourseChord,
  type Shape,
  type Slip,
  type Part,
  type PlacedBar,
  type SittingPart,
} from '../practice/course'
import {
  courseStore,
  useCourse,
  type Before,
  type CourseSession,
} from '../store/courseStore'
import { useMidi } from '../store/midiStore'
import { BeatGrid, GridLegend } from './BeatGrid'
import { ChordKeys } from './ChordKeys'
import {
  heldBackText,
  lessonLabel,
  pieceTitle,
  slipText,
  tempoLabel,
} from './courseText'
import { goalLine } from './goalLine'

// Well within what the store gives the audio device ahead.
const MUSIC_MS = 40

type Of<P extends CourseSession['phase']> = Extract<CourseSession, { phase: P }>

const PART_NAMES = { new: 'New', review: 'Review', play: 'Play' } as const

// Course's Stage (PIANO.md §6.11): new chords one by one, a rhythm hand by hand,
// then charts of whole progressions, how many bars of the last were clean and the
// change that held it back.
export function CourseStage({ onEnd }: { onEnd: () => void }) {
  const session = useCourse((s) => s.session)
  const phase = session?.phase
  // The music, or a screen that goes on by itself.
  const running = phase !== undefined && phase !== 'chords'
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
    const onHide = () => {
      if (document.hidden) courseStore.getState().hush()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      cancelAnimationFrame(frame)
      clearInterval(timer)
    }
  }, [running])

  if (session === null) return null
  const { part, review } = session
  return (
    <main className="flex min-h-screen flex-col bg-surface text-ink">
      <header className="flex items-center gap-3 px-4 py-4 sm:px-6">
        <span className="min-w-0 flex-1 truncate font-semibold text-ink-soft">
          <b className="text-ink">
            {PART_NAMES[part.kind]}
            {review && review.of > 1 && ` ${review.number} of ${review.of}`}
          </b>{' '}
          · {lessonLabel(part)}
        </span>
        <span className="flex-none font-semibold tabular-nums text-ink-soft">
          {tempoLabel(part.rhythm, session.beatsPerMinute)}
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
        {session.phase === 'change' && <Change session={session} />}
        {session.phase === 'done' && <Done session={session} onHome={onEnd} />}
      </div>
    </main>
  )
}

function GoOn({ children }: { children: string }) {
  const goOn = useCourse((s) => s.goOn)
  return (
    <RaisedButton variant="outline" size="sm" onClick={goOn}>
      {children} ▶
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
      {...(chord.shape && { range: SHAPE_RANGE })}
      label={`${name} on the keyboard, L for the left hand and R for the right`}
    />
  )
}

// The keys of a bar, on as many as the rhythm ever takes.
function BarKeys({ bar, part }: { bar: PlacedBar; part: SittingPart }) {
  const { rhythm, piece } = part
  const held = useMidi((s) => s.heldNotes)
  const { lh, rh } = keysOf(bar.notes)
  return (
    <ChordKeys
      left={lh}
      right={rh}
      held={held}
      range={keyRange(
        getRhythm(rhythm),
        piece.bars.flat().some(({ shape }) => shape),
      )}
      label="This bar on the keyboard, L for the left hand and R for the right"
    />
  )
}

const SHAPE_TEXT: Record<Shape, string> = {
  root: 'The root at the bottom.',
  middle: 'The root in the middle, 2nd inversion.',
  backwards: 'The root on top, 1st inversion.',
}

const isLongName = (chord: CourseChord) => courseChordName(chord).length > 5

// The chord, and under it the shape where one is asked for.
function ChordName({ chord }: { chord: CourseChord }) {
  return (
    <span className="inline-flex flex-col items-center leading-none">
      {courseChordName(chord)}
      {chord.shape && (
        <span className="mt-0.5 text-[max(0.4em,11px)] font-bold leading-none tracking-normal">
          {chord.shape}
        </span>
      )}
    </span>
  )
}

function SameHand({ session }: { session: Of<'chords'> }) {
  const { lesson } = session.part
  const chord = session.chords[session.index]
  if (chord === undefined || lesson.kind !== 'chords') return null
  const { names, sameBass } = sameHand(chord, lesson)
  if (names.length === 0) return null
  return (
    <p className="text-center text-ink-soft">
      {sameBass ? 'The same keys are' : 'The same right hand plays'}{' '}
      <b>{names.join(', ')}</b>
      {sameBass ? '.' : ', each over its own root.'}
    </p>
  )
}

function NewChords({ session }: { session: Of<'chords'> }) {
  const { chords, index, wrong, otherShape } = session
  const chord = chords[index]
  if (chord === undefined) return null
  return (
    <>
      <span className="font-semibold text-ink-muted">
        New chord {index + 1} of {chords.length}
      </span>
      <span className="text-7xl font-extrabold tracking-tight">
        <ChordName chord={chord} />
      </span>
      <Keys chord={chord} wrong={[...wrong]} />
      <SameHand session={session} />
      <p role="status" className="min-h-12 text-center text-ink-soft">
        {wrong.length > 0 ? (
          <b className="text-danger">✕ Not in this chord</b>
        ) : otherShape ? (
          <b className="text-warn">The right chord, but in another shape</b>
        ) : chord.shape ? (
          `${SHAPE_TEXT[chord.shape]} Both hands together, in any octave.`
        ) : (
          'Play both hands together. Any inversion is right, and any octave.'
        )}
      </p>
      <GoOn>Go on</GoOn>
    </>
  )
}

const HANDS = {
  none: ['Listen', 'Both hands, two bars. Then the right hand is yours.'],
  right: ['Right hand', 'The app plays the left.'],
  both: ['Both hands', 'All yours.'],
} as const satisfies Record<Part, readonly [title: string, note: string]>

// For a rhythm that leaves the right hand to a tune.
const LEFT_ALONE = {
  none: ['Listen', 'Two bars. Then the left hand is yours.'],
  right: ['Listen', 'The app plays the left hand again.'],
  both: ['Left hand', 'Yours. The right may play along or rest.'],
} as const satisfies Record<Part, readonly [title: string, note: string]>

function Learning({ session }: { session: Of<'learning'> }) {
  const { position, next, step, target, coming, lastBar } = session
  const { bar, count } = position
  const { chords, meter } = bar
  const chord =
    chords[Math.floor((Math.max(0, count) * chords.length) / meter.counts)]
  const after = next?.chords[0]
  const isNew =
    chord && after && courseChordLabel(after) !== courseChordLabel(chord)
  const { rhythm } = session.part
  const solo = !hasRightHand(getRhythm(rhythm))
  const [title, note] = (solo ? LEFT_ALONE : HANDS)[bar.part]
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
            {chord && <ChordName chord={chord} />}
          </span>
          <p className="min-h-6 text-ink-soft">
            {isNew && `next ${courseChordLabel(after)}`}
          </p>
        </div>
      </div>
      <BeatGrid position={position} />
      <GridLegend position={position} />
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
            `Coming up: ${comingText(bar, coming, solo)}`
          )}
        </span>
        {lastBar !== null && lastBar.part !== 'none' && (
          <LastBar
            clean={
              lastBar.part === 'right'
                ? lastBar.verdict.right
                : lastBar.verdict.both
            }
            slips={lastBar.verdict.slips.filter(
              ({ hand }) => lastBar.part === 'both' || hand !== 'lh',
            )}
          />
        )}
      </div>
      <BarKeys bar={bar} part={session.part} />
      <GoOn>Go on</GoOn>
    </>
  )
}

function comingText(
  now: Of<'learning'>['position']['bar'],
  coming: Of<'learning'>['position']['bar'],
  solo: boolean,
): string {
  const { part, beatsPerMinute } = coming
  if (part !== now.part) {
    if (part === 'both') return solo ? 'your left hand' : 'both hands'
    return now.part === 'both' ? 'the app takes the left hand' : 'your turn'
  }
  const by = Math.abs(beatsPerMinute - now.beatsPerMinute)
  return `${by} ${beatsPerMinute > now.beatsPerMinute ? 'faster' : 'slower'}`
}

// Clean bars in a row, out of what the step takes.
function Pips({
  clean,
  needed,
  of = 'clean bars',
}: {
  clean: number
  needed: number
  of?: string
}) {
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
      {full} of {needed} {of}
    </>
  )
}

const MOST_SLIPS = 2

function LastBar({ clean, slips }: { clean: boolean; slips: readonly Slip[] }) {
  if (clean) {
    return <span className="text-primary-light">✓ Last bar clean</span>
  }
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
  const { piece, rhythm } = session.part
  return (
    <div className="flex w-full items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          {pieceTitle(piece)}
        </h1>
        <p className="text-ink-soft">{getRhythm(rhythm).name}</p>
        {piece.tune && <Tune />}
      </div>
      {children}
    </div>
  )
}

function Tune() {
  const on = useCourse((s) => s.record.tune)
  const setTune = useCourse((s) => s.setTune)
  return (
    <span className="mt-2 flex items-center gap-2.5 font-semibold">
      <Toggle aria-label="Tune" checked={on} onChange={setTune} />
      {on ? 'Tune, played by the app' : 'Tune off'}
    </span>
  )
}

function Ready({ session }: { session: Of<'ready'> }) {
  const goOn = useCourse((s) => s.goOn)
  const { part, before, goesOnIn } = session
  const review = part.kind === 'review'
  return (
    <>
      {before && <WhatWas before={before} />}
      <PieceTitle session={session} />
      <Chart bars={part.piece.bars} at={null} results={[]} />
      <p className="text-center text-ink-soft">
        {goesOnIn === null
          ? 'Any key starts the count.'
          : `Counts itself in after ${goesOnIn} s, or any key does.`}{' '}
        {review
          ? 'From memory: two slipped bars bring the beat back.'
          : 'If you slip, join back in anywhere.'}
      </p>
      <RaisedButton variant="primary" size="lg" onClick={goOn}>
        Start ▶
      </RaisedButton>
    </>
  )
}

// What the part before came to.
function beforeText(before: Before, today: string): string {
  if (before.kind === 'quiet') {
    return 'No keys for the last four bars, so that one doesn’t count.'
  }
  const { name } = before
  if (before.kind !== 'reviewed') {
    return before.kind === 'learned'
      ? `✓ ${name} is learned.`
      : `Enough new for today. ${name} goes on next time.`
  }
  const { clean, bars } = before.score
  const days = daysBetween(today, before.due)
  const back = days <= 1 ? 'tomorrow' : `in ${days} days`
  const title = before.solid ? `★ ${name} is solid` : name
  return `${title}: ${clean} of ${bars} bars clean. Back ${back}.`
}

function WhatWas({ before }: { before: Before }) {
  const today = useCourse((s) => s.today)
  return (
    <p role="status" className="text-center font-semibold text-info-light">
      {beforeText(before, today)}
    </p>
  )
}

function Playing({ session }: { session: Of<'playing'> }) {
  const { bar, count, results, part, grid } = session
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
      <Chart bars={part.piece.bars} at={bar} results={results} />
      {/* A review keeps the room for the grid, or the chart would jump. */}
      <div className={cx('w-full', part.kind === 'review' && 'min-h-[204px]')}>
        {grid === null ? (
          <p role="status" className="min-h-6 text-center text-ink-soft">
            {bar < 0 && 'One bar to count in.'}
          </p>
        ) : (
          <BeatGrid position={grid} />
        )}
      </div>
    </>
  )
}

function Change({ session }: { session: Of<'change'> }) {
  const { part, change, clean, position, next, lastBar } = session
  const [from, to] = [change.from, change.to].map(courseChordLabel)
  const chord = position.bar.chords[0]
  const now = chord && courseChordLabel(chord)
  const after = next?.chords[0]
  const then = after && courseChordLabel(after)
  return (
    <>
      <div className="flex w-full items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            {from} ⇄ {to}
          </h1>
          <p className="text-ink-soft">
            Round and round, until it is clean {CLEAN_PASSES} times running.
          </p>
        </div>
        <div className="text-right">
          <span className="text-4xl font-extrabold tracking-tight sm:text-5xl">
            {chord && <ChordName chord={chord} />}
          </span>
          <p className="min-h-6 text-ink-soft">
            {then !== undefined && then !== now && `next ${then}`}
          </p>
        </div>
      </div>
      <BeatGrid position={position} />
      <div
        role="status"
        className="flex min-h-[76px] w-full flex-col items-center gap-1 text-center"
      >
        <span className="font-extrabold text-ink-soft">
          <Pips clean={clean} needed={CLEAN_PASSES} of="times clean" />
        </span>
        {/* One left to a tune has something to say only of a wrong key. */}
        {lastBar && (lastBar.asks || !lastBar.both) && (
          <LastBar clean={lastBar.both} slips={lastBar.slips} />
        )}
      </div>
      <BarKeys bar={position.bar} part={part} />
      <GoOn>Back to the song</GoOn>
    </>
  )
}

const BARS_IN_LINE = 4
const LINES_SHOWN = 4
// More bars than this don't fit a wide screen's height four to a line.
const LONG_CHART = 20

// The chords, four bars to a line, as on a chart, or eight where all of a long one
// is up and has the width. While it plays only a few lines of it are: the one
// before, the one being played and what follows.
function Chart({
  bars,
  at,
  results,
}: {
  bars: readonly (readonly CourseChord[])[]
  at: number | null
  results: readonly (boolean | null)[]
}) {
  const lines = Math.ceil(bars.length / BARS_IN_LINE)
  const line = Math.floor(Math.max(0, at ?? 0) / BARS_IN_LINE)
  const top = Math.max(0, Math.min(line - 1, lines - LINES_SHOWN))
  const first = at === null ? 0 : top * BARS_IN_LINE
  const last = at === null ? bars.length : first + LINES_SHOWN * BARS_IN_LINE
  const long = at === null && bars.length > LONG_CHART
  return (
    <ol
      start={first + 1}
      className={cx(
        'grid w-full grid-cols-4 gap-1.5 sm:gap-2.5',
        long && 'lg:grid-cols-8',
      )}
    >
      {bars.map((chords, i) => {
        if (i < first || i >= last) return null
        const result = results[i] ?? null
        const here = i === at
        return (
          <li
            key={i}
            aria-current={here || undefined}
            className={cx(
              'relative flex h-16 flex-wrap content-center items-center justify-around rounded-xl border-2 px-1 font-extrabold sm:h-20',
              // On a phone, long names are smaller, and two go under one another.
              chords.length > 1
                ? 'gap-x-1 text-base leading-tight sm:text-2xl'
                : cx(
                    chords.some(isLongName) ? 'text-base' : 'text-xl',
                    'sm:text-3xl',
                    long && 'lg:text-2xl',
                  ),
              here
                ? 'border-ink bg-ink text-surface'
                : result === false
                  ? 'border-danger bg-danger-tint'
                  : 'border-card-border bg-card',
            )}
          >
            {chords.map((chord, c) => (
              <ChordName key={c} chord={chord} />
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
  const goOn = useCourse((s) => s.goOn)
  const goalMinutes = useApp((s) => s.goalMinutes)
  const [days] = useState(allDays)
  const [todayKey] = useState(() => localDateKey(new Date()))
  const { score, results, part, heldBack, upNext, goesOnIn } = session
  return (
    <>
      <PieceTitle session={session} />
      <Chart bars={part.piece.bars} at={null} results={results} />
      <div
        role="status"
        className="flex flex-col items-center gap-1 text-center"
      >
        <span className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          {score.clean} of {score.bars} bars clean
        </span>
        {heldBack ? (
          <>
            <span className="text-lg">
              The change to <b>{courseChordLabel(heldBack.to)}</b> held you
              back: {heldBackText(heldBack)}.
            </span>
            <b className="text-lg text-info-light">
              Any key practices {courseChordLabel(heldBack.from)} ⇄{' '}
              {courseChordLabel(heldBack.to)}, then the song again.
            </b>
          </>
        ) : (
          <NextStep session={session} />
        )}
        <span className="text-ink-muted">
          {goalLine(
            minutesOn(days, todayKey),
            goalMinutes,
            computeStreak(days, goalMinutes, todayKey),
          )}
        </span>
      </div>
      {upNext && goesOnIn !== null && (
        <p className="text-center text-ink-soft">
          Next, in {goesOnIn} s: {pieceTitle(upNext.piece)}
          {heldBack ? '.' : ', or any key goes on.'}
        </p>
      )}
      <div className="flex flex-wrap justify-center gap-3">
        {upNext ? (
          <RaisedButton
            variant={heldBack ? 'outline' : 'primary'}
            size="lg"
            onClick={goOn}
          >
            Next ▶
          </RaisedButton>
        ) : (
          <RaisedButton
            variant={heldBack ? 'outline' : 'primary'}
            size="lg"
            onClick={onceMore}
          >
            Once more ▶
          </RaisedButton>
        )}
        <RaisedButton variant="outline" size="lg" onClick={onHome}>
          Home
        </RaisedButton>
      </div>
    </>
  )
}

function NextStep({ session }: { session: Of<'done'> }) {
  const record = useCourse((s) => s.record)
  const { part, score, nextTempo, upToSpeed } = session
  const { lesson, rhythm } = part
  const target = TARGET_TEMPO[rhythm]
  const days = record.solidDays[lesson.id]?.length ?? 0
  const text = (() => {
    // Another version of the rhythm adds no day to the lesson.
    if (upToSpeed && lesson.kind === 'rhythm' && lesson.rhythm !== rhythm) {
      return 'Up to speed.'
    }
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
