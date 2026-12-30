import { useMemo, useState, type ReactNode } from 'react'
import { useToday } from '../../shared/today'
import { cx } from '../../shared/ui/cx'
import { Card, Chip, RaisedButton, SectionLabel } from '../../shared/ui/ui'
import { OPEN_LESSONS } from '../practice/course'
import { barMap } from '../practice/pieces'
import {
  goalInHand,
  planRoutine,
  type GoalInHand,
  type SessionSize,
} from '../practice/routine'
import { courseStore, useCourse } from '../store/courseStore'
import { usePieces } from '../store/piecesStore'
import { usePractice } from '../store/practiceStore'
import { useReading } from '../store/readingStore'
import { routineFacts, routineStore, useRoutine } from '../store/routineStore'
import { AddPiece } from './AddPiece'
import { barsClean, countOf } from './barWords'
import { SIZE_NAMES, thenText, thingName, whyText } from './routineText'

const SIZES: readonly SessionSize[] = ['short', 'normal']

const setGoal = routineStore.getState().setGoal

// Today's practice on Home (PIANO.md §6.13, §7.1): what the player is working on,
// the first thing of the session and one Start. Without a goal it asks for one.
export function RoutineCard({
  onStart,
}: {
  onStart: (size: SessionSize) => void
}) {
  const record = useRoutine((s) => s.record)
  const pieces = usePieces((s) => s.pieces)
  const course = useCourse((s) => s.record)
  const level = useReading((s) => s.level)
  const songs = usePractice((s) => s.songsByEar)
  const progress = usePractice((s) => s.progress)
  const today = useToday()
  const facts = useMemo(
    () => routineFacts(),
    // Read from the stores, so worked out again on what moves it there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pieces, course, level, songs, progress, today],
  )
  const [changing, setChanging] = useState(false)
  const goal = goalInHand(record, facts)

  if (goal === null && record.folded && !changing) {
    return (
      <button
        type="button"
        className="-my-1 self-start py-1 text-[15px] font-semibold text-info-light underline"
        onClick={() => routineStore.getState().fold(false)}
      >
        What are you working on?
      </button>
    )
  }
  return (
    <Card
      role="region"
      aria-label="Today"
      className="flex flex-col gap-3.5 p-5 sm:px-6"
    >
      {goal === null || changing ? (
        <AskGoal
          onDone={() => setChanging(false)}
          onCancel={
            goal === null
              ? () => routineStore.getState().fold(true)
              : () => setChanging(false)
          }
          cancel={goal === null ? 'Not now' : 'Keep it'}
        />
      ) : (
        <Session
          goal={goal}
          onChange={() => setChanging(true)}
          onStart={onStart}
          plan={(size) => planRoutine(size, record, facts) ?? []}
        />
      )}
    </Card>
  )
}

function Session({
  goal,
  plan,
  onChange,
  onStart,
}: {
  goal: GoalInHand
  plan: (size: SessionSize) => NonNullable<ReturnType<typeof planRoutine>>
  onChange: () => void
  onStart: (size: SessionSize) => void
}) {
  // Normal every time: a quick day mustn't make tomorrow short.
  const [size, setSize] = useState<SessionSize>('normal')
  const things = plan(size)
  const [first] = things
  const then = thenText(things)
  if (first === undefined) return null
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <SectionLabel>Working on</SectionLabel>
          <span className="text-xl font-extrabold break-words">
            {goal.kind === 'course' ? 'The course' : goal.piece.name}
          </span>
          <span className="text-[15px] text-ink-soft">{standing(goal)}</span>
        </div>
        <RaisedButton
          variant="outline"
          size="sm"
          className="flex-none"
          onClick={onChange}
        >
          Change
        </RaisedButton>
      </div>

      <div role="radiogroup" aria-label="Session" className="flex gap-2">
        {SIZES.map((id) => (
          <Chip
            key={id}
            role="radio"
            aria-checked={size === id}
            selected={size === id}
            onClick={() => setSize(id)}
            className="px-4 py-2 text-base"
          >
            {SIZE_NAMES[id]}
          </Chip>
        ))}
      </div>

      <div className="flex flex-col gap-0.5">
        <span className="text-2xl font-extrabold leading-tight break-words">
          {thingName(first)}{' '}
          <span className="text-[15px] font-semibold whitespace-nowrap text-ink-soft">
            {first.minutes} min
          </span>
        </span>
        <span className="text-[15px] text-ink-soft">{whyText(first)}</span>
        {then !== null && (
          <span className="text-[15px] break-words text-ink-muted">{then}</span>
        )}
      </div>

      <RaisedButton
        variant="primary"
        size="lg"
        className="w-full"
        onClick={() => onStart(size)}
      >
        Start ▶
      </RaisedButton>
    </>
  )
}

// How far it is.
function standing(goal: GoalInHand): string {
  if (goal.kind === 'course') return goal.lesson
  const { bars, marks = [] } = goal.piece
  const map = barMap(bars, marks)
  return countOf(map, 'clean') === map.length
    ? 'Every bar is clean'
    : barsClean(map)
}

type Step = 'goal' | 'lesson' | 'piece'

function AskGoal({
  cancel,
  onDone,
  onCancel,
}: {
  cancel: string
  onDone: () => void
  onCancel: () => void
}) {
  const course = useCourse((s) => s.record)
  const pieces = usePieces((s) => s.pieces)
  const [step, setStep] = useState<Step>('goal')
  const here = goalInHand(
    { goal: { kind: 'course' }, lastEasy: null, folded: false },
    { course, pieces },
  )
  const pickCourse = () => {
    setGoal({ kind: 'course' })
    onDone()
  }
  const pickPiece = (id: string) => {
    setGoal({ kind: 'piece', id })
    onDone()
  }

  if (step === 'lesson') {
    return (
      <>
        <Question>Which lesson have you reached?</Question>
        <span className="text-[15px] text-ink-soft">
          Tap the last one you have watched. Everything before it counts as
          watched too.
        </span>
        <Choices>
          {OPEN_LESSONS.map(({ id, name }) => (
            <Choice
              key={id}
              title={name}
              onClick={() => {
                courseStore.getState().watch(id)
                pickCourse()
              }}
            />
          ))}
        </Choices>
        <Back onClick={() => setStep('goal')}>Back</Back>
      </>
    )
  }

  if (step === 'piece') {
    return (
      <>
        <Question>Which piece?</Question>
        {pieces.length > 0 && (
          <Choices>
            {pieces.map(({ id, name, bars, marks }) => (
              <Choice
                key={id}
                title={name}
                note={marks && barsClean(barMap(bars, marks))}
                onClick={() => pickPiece(id)}
              />
            ))}
          </Choices>
        )}
        <AddPiece
          variant={pieces.length > 0 ? 'raised' : 'primary'}
          className="border-0! bg-transparent! p-0! shadow-none!"
          onAdded={pickPiece}
        />
        <Back onClick={() => setStep('goal')}>Back</Back>
      </>
    )
  }

  return (
    <>
      <Question>What are you working on?</Question>
      <Choices>
        <Choice
          title="Continue the course"
          note={
            here?.kind === 'course'
              ? `From ${here.lesson}`
              : 'Say which lesson you have reached'
          }
          onClick={() => (here === null ? setStep('lesson') : pickCourse())}
        />
        <Choice
          title="Learn a piece"
          note={pieces.length > 0 ? 'Pick which one' : 'Add its score first'}
          onClick={() => setStep('piece')}
        />
      </Choices>
      <Back onClick={onCancel}>{cancel}</Back>
    </>
  )
}

const Question = ({ children }: { children: ReactNode }) => (
  <span className="text-2xl font-extrabold">{children}</span>
)

const Choices = ({ children }: { children: ReactNode }) => (
  <ul className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
    {children}
  </ul>
)

function Choice({
  title,
  note,
  onClick,
}: {
  title: string
  note?: string
  onClick: () => void
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={cx(
          'flex w-full flex-col rounded-[14px] border-2 border-card-border px-4 py-2.5 text-left',
          'hover:border-primary',
        )}
      >
        <span className="text-[17px] font-extrabold break-words">{title}</span>
        {note !== undefined && (
          <span className="text-[15px] text-ink-soft">{note}</span>
        )}
      </button>
    </li>
  )
}

const Back = ({
  children,
  onClick,
}: {
  children: ReactNode
  onClick: () => void
}) => (
  <RaisedButton
    variant="outline"
    size="sm"
    className="self-start"
    onClick={onClick}
  >
    {children}
  </RaisedButton>
)
