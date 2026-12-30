import { useEffect, useRef, type ReactNode } from 'react'
import { cx } from '../../shared/ui/cx'
import { RaisedButton } from '../../shared/ui/ui'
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

// One slim line, so that a phone on its side still has room for the music.
function RoutineBar({ session }: { session: RoutineSession }) {
  const { size, things, index, phase, playedMs } = session
  const thing = things[index]
  if (thing === undefined) return null
  const minutes = minutesOf(playedMs[index] ?? 0)
  const isUp = minutes >= thing.minutes
  const after = things[index + 1]
  const finished = phase === 'finished'
  // Ended or played long enough, so what comes next is said.
  const isNext = isUp || phase === 'result' || finished
  return (
    <div
      role="region"
      aria-label="Practice routine"
      className="flex flex-none items-center gap-3 border-b-2 border-card-border bg-card px-4 pt-[env(safe-area-inset-top)] sm:px-6"
    >
      {!finished && (
        <span className="min-w-0 truncate font-semibold text-ink-soft">
          {/* On a phone the name of what comes next needs the room. */}
          <span className={cx(isNext && 'max-sm:hidden')}>
            {SIZE_NAMES[size]},{' '}
          </span>
          {index + 1} of {things.length}
        </span>
      )}
      <span
        role="status"
        className={cx(
          'flex-none font-semibold whitespace-nowrap tabular-nums',
          isUp || finished ? 'text-primary-light' : 'text-ink-soft',
        )}
      >
        {finished
          ? `✓ ${totalText(playedMs)}`
          : isUp
            ? `✓ ${thing.minutes} min done`
            : `${minutes} of ${thing.minutes} min`}
      </span>
      <RaisedButton
        variant={isNext ? 'primary' : 'outline'}
        size="sm"
        className="my-1.5 ml-auto min-w-0 max-w-[50%] flex-none"
        onClick={next}
      >
        <span className="truncate">
          {finished
            ? 'Home'
            : after === undefined
              ? 'Finish'
              : isNext
                ? `Next: ${thingName(after)}`
                : 'Next'}
        </span>
        {!finished && after !== undefined && <span aria-hidden>▶</span>}
      </RaisedButton>
    </div>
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
  const played = useRoutine(({ session }) => session?.playedMs)
  if (played === undefined) return null
  return (
    <div className="fixed inset-0 overflow-y-auto bg-surface text-ink">
      <Panel>
        <h1 className="text-4xl font-extrabold tracking-tight">
          ✓ {totalText(played)}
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
