// Home (DESIGN.md §2): what belongs to the whole app on top — the build, a
// waiting update, the goal and streak, today's practice — then the Chords | Scales | Reading |
// Course | Pieces | Melodies | Theory switch, and under it that one's own Home.

import { useState, type CSSProperties } from 'react'
import { CourseHome } from '../piano/components/CourseHome'
import { DevicePicker } from '../piano/components/DevicePicker'
import { PianoHome } from '../piano/components/PianoHome'
import { PiecesHome } from '../piano/components/PiecesHome'
import { ReadingHome } from '../piano/components/ReadingHome'
import { RoutineCard } from '../piano/components/RoutineCard'
import { TheoryHome } from '../piano/components/TheoryHome'
import { midiAvailable } from '../piano/midiInput'
import { usePractice as usePiano } from '../piano/store/practiceStore'
import type { Side } from '../piano/practice'
import type { TopicId } from '../piano/practice/quiz'
import type { SessionSize } from '../piano/practice/routine'
import { MelodiesHome } from '../melodies/components/MelodiesHome'
import type { PresetId } from '../melodies/theory'
import type { Part } from '../shared/appState'
import { allDays, useApp } from '../shared/appStore'
import {
  computeStreak,
  goalMinutesLeft,
  lastDateKeys,
  localDateKey,
  meetsGoal,
  minutesOn,
} from '../shared/days'
import { reloadToUpdate, useReloadWhenDue, useUpdateReady } from '../shared/pwa'
import { useToday } from '../shared/today'
import { cx } from '../shared/ui/cx'
import { Card, RaisedButton } from '../shared/ui/ui'
import { usesMidi } from './part'

export function Home({
  part,
  onSettings,
  onRoutine,
  onStartPiano,
  onPianoSheet,
  onPresets,
  onShowKnown,
  onProgress,
  onStartReading,
  onFindLevel,
  onCourse,
  onPiece,
  onTopic,
  onMelodiesPreset,
}: {
  part: Part
  onSettings: () => void
  onRoutine: (size: SessionSize) => void
  onStartPiano: () => void
  onPianoSheet: () => void
  onPresets: (open: string | null) => void
  onShowKnown: () => void
  onProgress: () => void
  onStartReading: () => void
  onFindLevel: () => void
  onCourse: () => void
  onPiece: (id: string) => void
  onTopic: (id: TopicId) => void
  onMelodiesPreset: (id: PresetId) => void
}) {
  const updateReady = useUpdateReady()
  useReloadWhenDue()
  // What is here is worked out for the day it opens on, so a new day opens it
  // again.
  const today = useToday()
  return (
    <div key={today} className="flex flex-col gap-5">
      <header className="flex items-center gap-3">
        <div className="flex flex-col sm:flex-row sm:items-end sm:gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight">
            PlayingMusic
          </h1>
          <BuildTag />
        </div>
        <span className="flex-1" />
        {usesMidi(part) && <DevicePicker />}
        <RaisedButton size="sm" aria-label="Settings" onClick={onSettings}>
          ⚙
        </RaisedButton>
      </header>

      {updateReady && (
        <Card className="flex items-center justify-between gap-3 border-info-border bg-info-tint p-4">
          <span className="font-semibold text-info-light">Update ready</span>
          <RaisedButton size="sm" variant="primary" onClick={reloadToUpdate}>
            Reload
          </RaisedButton>
        </Card>
      )}

      <GoalCard />
      {midiAvailable() && <RoutineCard onStart={onRoutine} />}
      <HomeSwitch part={part} />

      {part === 'piano' && (
        <PianoHome
          onStart={onStartPiano}
          onOpenSheet={onPianoSheet}
          onPresets={onPresets}
          onShowKnown={onShowKnown}
          onProgress={onProgress}
        />
      )}
      {part === 'reading' && (
        <ReadingHome
          onStart={onStartReading}
          onFindLevel={onFindLevel}
          onProgress={onProgress}
        />
      )}
      {part === 'course' && <CourseHome onOpen={onCourse} />}
      {part === 'pieces' && <PiecesHome onOpen={onPiece} />}
      {part === 'melodies' && <MelodiesHome onOpen={onMelodiesPreset} />}
      {part === 'theory' && <TheoryHome onStart={onTopic} />}
    </div>
  )
}

// The spec version this build implements, under the wordmark, with the licenses of
// what it is built with (DESIGN.md §5). A build off any
// branch but master also names the branch — that is the whole point on a
// deployed preview, where the URL is the same as production's.
function BuildTag() {
  const preview = __APP_BRANCH__ !== '' && __APP_BRANCH__ !== 'master'
  return (
    <span className="text-[11px] font-semibold text-ink-muted sm:pb-1">
      v{__APP_VERSION__}
      {preview && (
        <>
          {' · '}
          <b className="text-info">{__APP_BRANCH__}</b>
        </>
      )}
      {' · '}
      <a
        href={`${import.meta.env.BASE_URL}licenses.txt`}
        target="_blank"
        rel="noreferrer"
        className="underline"
      >
        Licenses
      </a>
    </span>
  )
}

const CALENDAR_DAYS = 14

// The streak, today against the goal, and the last two weeks (DESIGN.md §3):
// minutes from either side, so it sits above the switch between them.
function GoalCard() {
  const goal = useApp((s) => s.goalMinutes)
  // Read once per mount; Home remounts after every session and on a new day.
  const [{ days, todayKey }] = useState(() => ({
    days: allDays(),
    todayKey: localDateKey(new Date()),
  }))
  const today = minutesOn(days, todayKey)
  const streak = computeStreak(days, goal, todayKey)
  const left = goalMinutesLeft(days, goal, todayKey)

  return (
    <Card
      aria-label="Daily goal"
      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-8 sm:px-6"
    >
      <div className="flex flex-1 flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-lg font-extrabold">
            {streak > 0 ? `🔥 ${streak}-day streak` : 'No streak yet'}
          </span>
          <span className="font-semibold text-ink-soft tabular-nums">
            {Math.floor(today)} / {goal} min today
          </span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-track">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${Math.min(100, (100 * today) / goal)}%` }}
          />
        </div>
        <span className="text-sm text-ink-muted">
          {left <= 0
            ? 'Goal met for today'
            : `${Math.ceil(left)} more min today ${streak > 0 ? 'keeps' : 'starts'} the streak`}
        </span>
      </div>
      <div
        role="img"
        aria-label={`Goal met on ${
          lastDateKeys(todayKey, CALENDAR_DAYS).filter((key) =>
            meetsGoal(days[key], goal),
          ).length
        } of the last ${CALENDAR_DAYS} days`}
        className="grid grid-cols-14 gap-[5px] sm:grid-cols-7"
      >
        {lastDateKeys(todayKey, CALENDAR_DAYS).map((key) => (
          <span
            key={key}
            className={cx(
              'block aspect-square rounded-md sm:w-[22px]',
              meetsGoal(days[key], goal)
                ? 'bg-primary'
                : minutesOn(days, key) > 0
                  ? 'bg-primary-tint'
                  : 'bg-track',
              key === todayKey && 'border-2 border-dashed border-info',
            )}
          />
        ))}
      </div>
    </Card>
  )
}

type TabId = Side | Exclude<Part, 'piano'>

const TABS: readonly { id: TabId; label: string }[] = [
  { id: 'chords', label: 'Chords' },
  { id: 'scales', label: 'Scales' },
  { id: 'reading', label: 'Reading' },
  { id: 'course', label: 'Course' },
  { id: 'pieces', label: 'Pieces' },
  { id: 'melodies', label: 'Melodies' },
  { id: 'theory', label: 'Theory' },
]

// All of them don't fit a phone's width, so they stand in two rows there.
const phoneColumns = Math.ceil(TABS.length / 2)

// One switch for all of them (DESIGN.md §2). Chords and Scales are the piano
// store's own two sides, each with its own preset, so picking one sets both.
function HomeSwitch({ part }: { part: Part }) {
  const side = usePiano((s) => s.side)
  const setSide = usePiano((s) => s.setSide)
  const setPart = useApp((s) => s.setPart)
  const open: TabId = part === 'piano' ? side : part
  const pick = (id: TabId) => {
    if (id === 'chords' || id === 'scales') {
      setSide(id)
      setPart('piano')
    } else {
      setPart(id)
    }
  }
  return (
    <div
      role="radiogroup"
      aria-label="What to practice"
      style={
        {
          '--columns': TABS.length,
          '--phone-columns': phoneColumns,
        } as CSSProperties
      }
      className="grid w-full max-w-[720px] flex-none grid-cols-[repeat(var(--phone-columns),minmax(0,1fr))] overflow-hidden rounded-[14px] border-2 border-card-border sm:grid-cols-[repeat(var(--columns),minmax(0,1fr))]"
    >
      {TABS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={open === id}
          onClick={() => pick(id)}
          className={cx(
            'py-2.5 text-[12.5px] transition-colors sm:text-[15px]',
            open === id
              ? 'bg-primary font-extrabold text-primary-ink'
              : 'font-semibold text-ink-muted hover:text-ink-soft',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
