import { useEffect, useRef, type ReactNode } from 'react'
import { cx } from '../../shared/ui/cx'
import { RaisedButton } from '../../shared/ui/ui'
import { sessionTime } from '../practice/routine'
import { usePractice } from '../store/practiceStore'
import { useReading } from '../store/readingStore'
import {
  routineStore,
  useRoutine,
  type RoutineSession,
} from '../store/routineStore'
import { CourseStage } from './CourseStage'
import { MidiGate } from './MidiGate'
import { PieceStage } from './PieceStage'
import { ReadingReport } from './ReadingReport'
import { ReadingStage } from './ReadingStage'
import { ReportView } from './ReportView'
import {
  minutesOf,
  SIZE_NAMES,
  thingName,
  totalText,
  whyText,
} from './routineText'
import { StageView } from './StageView'
import { Toasts } from './Toasts'

const next = () => routineStore.getState().next()
const finish = () => routineStore.getState().finish()
const end = () => routineStore.getState().end()
const leave = () => routineStore.getState().leave()
const again = () => routineStore.getState().again()

// A mode's own screen under the routine's bar (PIANO.md §6.13). The frame is what
// `fixed` and `min-h-screen` mean inside it, so a screen made to fill the window
// fills what the bar leaves, and the notch is the bar's.
function RoutineFrame({
  session,
  children,
}: {
  session: RoutineSession
  children: ReactNode
}) {
  const { index, phase } = session
  const scroller = useRef<HTMLDivElement>(null)
  // What comes next begins at its top, however far down the last one was.
  useEffect(() => {
    scroller.current?.scrollTo(0, 0)
  }, [index, phase])
  return (
    <div className="fixed inset-0 flex flex-col bg-surface text-ink">
      <RoutineBar session={session} />
      <div className="relative min-h-0 flex-1 [--inset-top:0px] [transform:translateZ(0)]">
        <div
          ref={scroller}
          className="h-full overflow-y-auto [&_.min-h-screen]:min-h-full"
        >
          {children}
        </div>
      </div>
    </div>
  )
}

// One slim line, so that a phone on its side still has room for the music: which
// thing is on, the minutes of the whole session, and along its foot a stretch for
// each thing.
function RoutineBar({ session }: { session: RoutineSession }) {
  const { size, things, index, phase, playedMs } = session
  const thing = things[index]
  if (thing === undefined) return null
  const total = sessionTime(things, playedMs)
  const isUp = (playedMs[index] ?? 0) >= thing.minutes * 60_000
  const after = things[index + 1]
  const finished = phase === 'finished'
  // Ended or played long enough, so what comes next is said.
  const isNext = isUp || phase === 'result' || total.isUp
  return (
    <div
      role="region"
      aria-label="Practice routine"
      className="flex-none border-b-2 border-card-border bg-card pt-[env(safe-area-inset-top)]"
    >
      <div className="flex items-center gap-3 px-4 sm:px-6">
        <div
          role="status"
          className="flex min-w-0 items-center gap-3 font-semibold whitespace-nowrap text-ink-soft"
        >
          {!finished && (
            <span
              className={cx(
                'truncate',
                isUp && 'text-primary-light',
                // Two buttons need the room on a phone, and the foot says it too.
                total.isUp && 'max-sm:sr-only',
              )}
            >
              {isUp && '✓ '}
              <span className={cx(isNext && 'max-sm:hidden')}>
                {SIZE_NAMES[size]},{' '}
              </span>
              {index + 1} of {things.length}
            </span>
          )}
          <span
            className={cx(
              'flex-none tabular-nums',
              (total.isUp || finished) && 'text-primary-light',
            )}
          >
            {finished
              ? `✓ ${totalText(total.playedMs)}`
              : total.isUp
                ? `✓ ${total.minutes} min done`
                : `${minutesOf(total.playedMs)} of ${total.minutes} min`}
          </span>
        </div>
        <div className="my-1.5 ml-auto flex min-w-0 items-center gap-2">
          {finished ? (
            <BarButton primary onClick={next}>
              Home
            </BarButton>
          ) : (
            <>
              {after !== undefined && (
                <BarButton primary={isNext && !total.isUp} onClick={next}>
                  <span className="truncate">
                    {isNext && !total.isUp
                      ? `Next: ${thingName(after)}`
                      : 'Next'}
                  </span>
                  <span aria-hidden>▶</span>
                </BarButton>
              )}
              {(after === undefined || total.isUp) && (
                <BarButton primary={isNext} onClick={finish}>
                  Finish
                </BarButton>
              )}
            </>
          )}
        </div>
      </div>
      <div aria-hidden className="flex h-1.5 gap-1">
        {things.map(({ minutes }, i) => (
          <div
            key={i}
            style={{ flexGrow: minutes }}
            className={cx(
              'basis-0 overflow-hidden',
              i === index && !finished ? 'bg-ink-muted' : 'bg-track',
            )}
          >
            <div
              className="h-full bg-primary"
              style={{
                width: `${Math.min(100, (playedMs[i] ?? 0) / (minutes * 600))}%`,
              }}
            />
          </div>
        ))}
      </div>
    </div>
  )
}

function BarButton({
  primary = false,
  onClick,
  children,
}: {
  primary?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <RaisedButton
      variant={primary ? 'primary' : 'outline'}
      size="sm"
      className="min-w-0"
      onClick={onClick}
    >
      {children}
    </RaisedButton>
  )
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      {children}
    </main>
  )
}

function EndButton() {
  return (
    <RaisedButton variant="outline" size="sm" onClick={end}>
      End
    </RaisedButton>
  )
}

// Before a thing whose music would begin by itself.
function RoutineWait() {
  const thing = useRoutine(({ session }) => session?.things[session.index])
  if (thing === undefined) return null
  return (
    <Panel>
      <h1 className="text-4xl font-extrabold tracking-tight">
        {thingName(thing)}
      </h1>
      <p className="text-lg text-ink-soft">{whyText(thing)}</p>
      <RaisedButton
        variant="primary"
        size="lg"
        onClick={() => routineStore.getState().begin()}
      >
        Start ▶<span className="text-sm font-semibold">any key</span>
      </RaisedButton>
      <EndButton />
    </Panel>
  )
}

// Nothing is asked and nothing judged: what is played counts as it does on Home.
function YourPick() {
  return (
    <MidiGate onBack={leave}>
      <Panel>
        <h1 className="text-4xl font-extrabold tracking-tight">Your pick</h1>
        <p className="text-lg text-ink-soft">Just play. Anything counts.</p>
        <EndButton />
      </Panel>
    </MidiGate>
  )
}

// The end of a session whose last thing has nothing to show.
function RoutineTotal() {
  const session = useRoutine((s) => s.session)
  if (session === null) return null
  const { playedMs } = sessionTime(session.things, session.playedMs)
  return (
    <div className="fixed inset-0 overflow-y-auto bg-surface text-ink">
      <Panel>
        <h1 className="text-4xl font-extrabold tracking-tight">
          ✓ {totalText(playedMs)}
        </h1>
        <RaisedButton autoFocus variant="primary" size="lg" onClick={next}>
          Home
        </RaisedButton>
      </Panel>
    </div>
  )
}

// What a session shows: each thing on its mode's own screens, under the bar. The
// ones that lead out of the session, to the sheet or to Home, leave it or are
// left out.
export function RoutineScreen({ session }: { session: RoutineSession }) {
  if (session.bare) return <RoutineTotal />
  return (
    <RoutineFrame session={session}>
      <ThingScreen session={session} />
    </RoutineFrame>
  )
}

function ThingScreen({
  session: { things, index, phase },
}: {
  session: RoutineSession
}) {
  const report = usePractice((s) => s.report)
  const readingReport = useReading((s) => s.report)
  const thing = things[index]
  if (thing === undefined) return null
  if (phase === 'waiting') {
    return (
      <MidiGate onBack={leave}>
        <RoutineWait />
      </MidiGate>
    )
  }
  switch (thing.kind) {
    case 'easy':
      if (thing.easy === 'reading') {
        return readingReport !== null ? (
          <ReadingReport inRoutine onGoAgain={again} onHome={leave} />
        ) : (
          <MidiGate onBack={end}>
            <ReadingStage onEnd={end} />
          </MidiGate>
        )
      }
      return report !== null ? (
        <ReportView inRoutine onGoAgain={again} onHome={leave} />
      ) : (
        <>
          <MidiGate onBack={end}>
            <StageView onEnd={end} onOpenSheet={null} />
          </MidiGate>
          <Toasts />
        </>
      )
    case 'course':
      return (
        <MidiGate onBack={leave}>
          <CourseStage onEnd={leave} />
        </MidiGate>
      )
    case 'piece':
      return <PieceStage onEnd={leave} />
    case 'pick':
      return <YourPick />
  }
}
