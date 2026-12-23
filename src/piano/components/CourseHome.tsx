import { useEffect, useState } from 'react'
import { daysBetween } from '../../shared/days'
import { cx } from '../../shared/ui/cx'
import { Card, Chip, RaisedButton, SectionLabel } from '../../shared/ui/ui'
import {
  courseChordLabel,
  DAYS_FOR_SOLID,
  dueOn,
  getRhythm,
  isSolid,
  isDue,
  isWatched,
  nextLesson,
  OPEN_LESSONS,
  startTempo,
  TARGET_TEMPO,
  type ChordLesson,
  type CircleLesson,
  type CourseRecord,
  type Lesson,
  type RhythmId,
  type RhythmLesson,
  type Sitting,
} from '../practice/course'
import { courseStore, useCourse } from '../store/courseStore'
import { pageLabel, pieceTitle, tempoLabel } from './courseText'

// Home's Course tab (PIANO.md §7.1): Start with what it will play, and the
// lessons in the course's order with how each one stands.
export function CourseHome({ onOpen }: { onOpen: () => void }) {
  const plan = useCourse((s) => s.plan)
  // The goal or the day may be another since it was planned.
  useEffect(() => courseStore.getState().refresh(), [])
  const start = () => {
    courseStore.getState().start()
    onOpen()
  }
  const practice = (id: string, rhythm?: RhythmId) => {
    courseStore.getState().practice(id, rhythm)
    onOpen()
  }
  return (
    <div className="flex flex-col gap-5">
      {plan === null ? (
        <Card className="flex flex-col gap-1.5 p-5">
          <span className="text-2xl font-extrabold">
            Which lesson have you reached?
          </span>
          <span className="text-ink-soft">
            Tap the last one you have watched. Everything before it counts as
            watched too.
          </span>
        </Card>
      ) : (
        <Today plan={plan} onStart={start} />
      )}
      <Lessons onPractice={practice} />
    </div>
  )
}

const MOST_NAMED = 4

function reviewNames(names: readonly string[]): string {
  if (names.length === 0) return 'Nothing is due'
  if (names.length <= MOST_NAMED) return names.join(', ')
  const named = names.slice(0, MOST_NAMED - 1)
  return `${named.join(', ')} and ${names.length - named.length} more`
}

// The three parts of today's sitting.
function Today({ plan, onStart }: { plan: Sitting; onStart: () => void }) {
  const tempos = useCourse((s) => s.record.tempos)
  const { parts, minutes } = plan
  const reviews = parts.filter(({ kind }) => kind === 'review')
  const fresh = parts.find(({ kind }) => kind === 'new')
  const play = parts.find(({ kind }) => kind === 'play')
  // The rhythm where it doesn't stand above already, and the tempo where the
  // lesson won't change it first.
  const about = play
    ? [
        getRhythm(play.rhythm).name !== fresh?.lesson.name &&
          getRhythm(play.rhythm).name,
        !fresh &&
          tempoLabel(
            play.rhythm,
            tempos[play.rhythm] ?? startTempo(play.rhythm),
          ),
      ]
        .filter(Boolean)
        .join(', ')
    : ''
  return (
    <Card className="flex flex-col gap-3.5 p-5">
      <SectionLabel>Today, about {minutes} min</SectionLabel>
      <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2.5">
        {fresh && (
          <>
            <dt className="font-semibold text-ink-muted">New</dt>
            <dd className="text-2xl font-extrabold leading-tight">
              {fresh.lesson.name}{' '}
              <span className="whitespace-nowrap text-[15px] font-semibold text-ink-soft">
                {pageLabel(fresh.lesson)}
              </span>
            </dd>
          </>
        )}
        <dt className="font-semibold text-ink-muted">Review</dt>
        <dd className={reviews.length > 0 ? 'font-extrabold' : 'text-ink-soft'}>
          {reviewNames(reviews.map(({ lesson }) => lesson.name))}
        </dd>
        {play && (
          <>
            <dt className="font-semibold text-ink-muted">Play</dt>
            <dd>
              <span className="font-extrabold">{pieceTitle(play.piece)}</span>
              {about !== '' && (
                <span className="block text-[15px] text-ink-soft">{about}</span>
              )}
            </dd>
          </>
        )}
      </dl>
      <RaisedButton
        variant="primary"
        size="lg"
        className="w-full"
        onClick={onStart}
      >
        Start ▶
      </RaisedButton>
    </Card>
  )
}

function Lessons({
  onPractice,
}: {
  onPractice: (id: string, rhythm?: RhythmId) => void
}) {
  const record = useCourse((s) => s.record)
  const watch = useCourse((s) => s.watch)
  const [open, setOpen] = useState<string | null>(null)
  const first = record.place === null
  const next = first ? undefined : nextLesson(record)?.id
  return (
    <Card className="overflow-hidden">
      <ul className="divide-y-2 divide-muted-border">
        {OPEN_LESSONS.map((lesson) => {
          const { id } = lesson
          const isOpen = open === id
          return (
            <li key={id}>
              <div className={cx('flex items-center', id === next && 'pr-3')}>
                <button
                  type="button"
                  aria-expanded={first ? undefined : isOpen}
                  onClick={() => {
                    if (first) watch(id)
                    else setOpen(isOpen ? null : id)
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left hover:bg-track/50"
                >
                  <Standing lesson={lesson} isNext={id === next} />
                </button>
                {id === next && (
                  <RaisedButton size="sm" onClick={() => watch(id)}>
                    I’ve watched it
                  </RaisedButton>
                )}
              </div>
              {isOpen && (
                <Details
                  lesson={lesson}
                  onPractice={onPractice}
                  onClose={() => setOpen(null)}
                />
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

// How a lesson stands, in a sign and a word.
function Standing({ lesson, isNext }: { lesson: Lesson; isNext: boolean }) {
  const record = useCourse((s) => s.record)
  const { id, name } = lesson
  const watched = isWatched(record, id)
  const solid = isSolid(record, id)
  const here = record.place === id
  const due = useCourse((s) => isDue(s.record, id, s.today)) && watched
  const [sign, word, color] = here
    ? ['➤', solid ? 'You are here, solid' : 'You are here', 'text-info-light']
    : solid
      ? ['★', 'Solid', 'text-primary-light']
      : watched
        ? ['◐', 'Learning', 'text-ink-soft']
        : ['○', 'Not yet', 'text-ink-muted']
  return (
    <>
      <span aria-hidden className={cx('w-5 flex-none text-center', color)}>
        {sign}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cx(
            'block text-[17px] font-extrabold leading-tight',
            !watched && 'text-ink-soft',
          )}
        >
          {name}
        </span>
        <span className="text-sm text-ink-muted">{pageLabel(lesson)}</span>
      </span>
      {/* The next one's button says it. */}
      {!isNext && (
        <span className={cx('flex-none text-sm font-semibold', color)}>
          {word}
          {due && <b className="text-warn">, due</b>}
        </span>
      )}
    </>
  )
}

function Details({
  lesson,
  onPractice,
  onClose,
}: {
  lesson: Lesson
  onPractice: (id: string, rhythm?: RhythmId) => void
  onClose: () => void
}) {
  const record = useCourse((s) => s.record)
  const watch = useCourse((s) => s.watch)
  const unwatch = useCourse((s) => s.unwatch)
  const [version, setVersion] = useState<RhythmId | null>(null)
  const today = useCourse((s) => s.today)
  const watched = isWatched(record, lesson.id)
  const rhythm = lesson.kind === 'rhythm' ? (version ?? lesson.rhythm) : null
  const days = record.solidDays[lesson.id]?.length ?? 0
  return (
    <div className="flex flex-col items-start gap-3 px-4 pb-4 pl-12">
      {lesson.kind === 'rhythm' && lesson.versions.length > 0 && (
        <Versions lesson={lesson} value={rhythm} onChange={setVersion} />
      )}
      {lesson.kind !== 'rhythm' && (
        <p className="text-ink-soft">{chordsText(lesson)}</p>
      )}
      {watched ? (
        <>
          <p className="text-[15px] text-ink-soft">
            {rhythm !== null &&
              `${tempoLabel(rhythm, record.tempos[rhythm] ?? startTempo(rhythm))} of ${TARGET_TEMPO[rhythm]}. `}
            {days < DAYS_FOR_SOLID &&
              `Solid takes a clean play up to speed on two days: ${days} so far.`}
            {days >= DAYS_FOR_SOLID && nextReview(record, lesson.id, today)}
          </p>
          <div className="flex flex-wrap gap-2.5">
            <RaisedButton
              variant="primary"
              onClick={() => onPractice(lesson.id, rhythm ?? undefined)}
            >
              Practice this ▶
            </RaisedButton>
            <RaisedButton
              variant="outline"
              onClick={() => {
                unwatch(lesson.id)
                onClose()
              }}
            >
              I haven’t watched it
            </RaisedButton>
          </div>
        </>
      ) : (
        <RaisedButton
          onClick={() => {
            watch(lesson.id)
            onClose()
          }}
        >
          I’ve watched up to here
        </RaisedButton>
      )}
    </div>
  )
}

function chordsText(lesson: ChordLesson | CircleLesson): string {
  if (lesson.kind === 'circle') {
    const rounds = lesson.drills.map(({ chords }) =>
      chords.map(courseChordLabel).join('  '),
    )
    return `${[...new Set(rounds)].join(', or ')}, in two shapes in turn`
  }
  const names = lesson.chords.map(courseChordLabel).join('  ')
  return lesson.inversions ? `${names}, each in three shapes` : names
}

function nextReview(record: CourseRecord, id: string, today: string): string {
  if (isDue(record, id, today)) return 'It is due for review.'
  const days = daysBetween(today, dueOn(record, id))
  return `Its next review is ${days === 1 ? 'tomorrow' : `in ${days} days`}.`
}

function Versions({
  lesson,
  value,
  onChange,
}: {
  lesson: RhythmLesson
  value: RhythmId | null
  onChange: (id: RhythmId) => void
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Version"
      className="flex flex-wrap gap-2"
    >
      {[lesson.rhythm, ...lesson.versions].map((id) => (
        <Chip
          key={id}
          role="radio"
          aria-checked={value === id}
          selected={value === id}
          onClick={() => onChange(id)}
          className="px-3 py-1.5 text-[15px]"
        >
          {getRhythm(id).name}
        </Chip>
      ))}
    </div>
  )
}
