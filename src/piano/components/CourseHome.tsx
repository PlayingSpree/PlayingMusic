import { useState } from 'react'
import { cx } from '../../shared/ui/cx'
import { Card, Chip, RaisedButton, SectionLabel } from '../../shared/ui/ui'
import {
  courseChordLabel,
  DAYS_FOR_SOLID,
  getRhythm,
  isSolid,
  isWatched,
  nextLesson,
  OPEN_LESSONS,
  startTempo,
  TARGET_TEMPO,
  type Lesson,
  type RhythmId,
  type RhythmLesson,
  type Sitting,
} from '../practice/course'
import { courseStore, useCourse } from '../store/courseStore'
import { pageLabel, tempoLabel } from './courseText'

// Home's Course tab (PIANO.md §7.1): Start with what it will play, and the
// lessons in the course's order with how each one stands.
export function CourseHome({ onOpen }: { onOpen: () => void }) {
  const plan = useCourse((s) => s.plan)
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
        <Continue plan={plan} onStart={start} />
      )}
      <Lessons onPractice={practice} />
    </div>
  )
}

function Continue({ plan, onStart }: { plan: Sitting; onStart: () => void }) {
  const tempos = useCourse((s) => s.record.tempos)
  const { lesson, rhythm, piece, teach } = plan
  // The rhythm where it doesn't stand above already, and the tempo where the
  // lesson won't change it first.
  const about = [
    (!teach || getRhythm(rhythm).name !== lesson.name) &&
      getRhythm(rhythm).name,
    !teach && tempoLabel(rhythm, tempos[rhythm] ?? startTempo(rhythm)),
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <Card className="flex flex-col gap-3.5 p-5">
      <SectionLabel>Continue</SectionLabel>
      <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2">
        {teach && (
          <>
            <dt className="font-semibold text-ink-muted">New</dt>
            <dd className="text-2xl font-extrabold leading-tight">
              {lesson.name}{' '}
              <span className="text-[15px] font-semibold text-ink-soft">
                {pageLabel(lesson)}
              </span>
            </dd>
          </>
        )}
        <dt className="font-semibold text-ink-muted">Play</dt>
        <dd>
          <span
            className={teach ? 'font-extrabold' : 'text-2xl font-extrabold'}
          >
            {piece.name} in {piece.key}
          </span>{' '}
          {about !== '' && (
            <span className="block text-[15px] text-ink-soft">{about}</span>
          )}
        </dd>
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
  const watched = isWatched(record, lesson.id)
  const rhythm = lesson.kind === 'rhythm' ? (version ?? lesson.rhythm) : null
  const days = record.solidDays[lesson.id]?.length ?? 0
  return (
    <div className="flex flex-col items-start gap-3 px-4 pb-4 pl-12">
      {lesson.kind === 'rhythm' && lesson.versions.length > 0 && (
        <Versions lesson={lesson} value={rhythm} onChange={setVersion} />
      )}
      {lesson.kind === 'chords' && (
        <p className="text-ink-soft">
          {lesson.chords.map(courseChordLabel).join('  ')}
        </p>
      )}
      {watched ? (
        <>
          <p className="text-[15px] text-ink-soft">
            {rhythm !== null &&
              `${tempoLabel(rhythm, record.tempos[rhythm] ?? startTempo(rhythm))} of ${TARGET_TEMPO[rhythm]}. `}
            {days < DAYS_FOR_SOLID &&
              `Solid takes a clean play up to speed on two days: ${days} so far.`}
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
