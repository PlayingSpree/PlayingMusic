// The app shell (DESIGN.md §2): one Home and one Settings over two sides.
// A Melodies session is its own store's state — running shows its Stage,
// finished its Report — and takes the screen while there is one. So does a session
// of the practice routine (PIANO.md §6.13), with Home behind it. Otherwise
// the view picked here shows: Home, Settings, or one of the piano side's
// screens.

import { useEffect, useState } from 'react'
import { CourseStage } from '../piano/components/CourseStage'
import { KnownStage } from '../piano/components/KnownStage'
import { MidiGate } from '../piano/components/MidiGate'
import { StageView } from '../piano/components/StageView'
import { ReportView } from '../piano/components/ReportView'
import { PieceStage } from '../piano/components/PieceStage'
import { ReadingProgress } from '../piano/components/ReadingProgress'
import { ReadingReport } from '../piano/components/ReadingReport'
import { ReadingStage } from '../piano/components/ReadingStage'
import { RoutineScreen } from '../piano/components/RoutineStage'
import { QuizReport } from '../piano/components/QuizReport'
import { QuizStage } from '../piano/components/QuizStage'
import { PresetsView } from '../piano/components/PresetsView'
import { ProgressView } from '../piano/components/ProgressView'
import { ChordStatsView } from '../piano/components/ChordStatsView'
import { SessionSheet as PianoSheet } from '../piano/components/SessionSheet'
import { Toasts } from '../piano/components/Toasts'
import { connectPiano, midiAvailable, startMidi } from '../piano/midiInput'
import { courseStore } from '../piano/store/courseStore'
import { knownStore } from '../piano/store/knownStore'
import { piecesStore } from '../piano/store/piecesStore'
import { practiceStore as pianoStore } from '../piano/store/practiceStore'
import { quizStore } from '../piano/store/quizStore'
import { readingStore } from '../piano/store/readingStore'
import { routineStore, useRoutine } from '../piano/store/routineStore'
import { appStorage as pianoStorage } from '../piano/storage'
import type { TopicId } from '../piano/practice/quiz'
import type { SessionSize } from '../piano/practice/routine'
import { Report as MelodiesReport } from '../melodies/components/Report'
import { SessionSheet as MelodiesSheet } from '../melodies/components/SessionSheet'
import { Stage as MelodiesStage } from '../melodies/components/Stage'
import {
  practiceStore as melodiesStore,
  usePractice as useMelodies,
} from '../melodies/store'
import { appStorage as melodiesStorage } from '../melodies/storage'
import type { PresetId } from '../melodies/theory'
import { useApp } from '../shared/appStore'
import { windowInUse } from '../shared/windowInUse'
import { Home } from './Home'
import { defaultPart, usesMidi } from './part'
import { Screen } from './Screen'
import { Settings } from './Settings'

type View =
  | 'home'
  | 'settings'
  | 'stage'
  | 'report'
  | 'known'
  | 'presets'
  | 'progress'
  | 'chordStats'
  | 'reading'
  | 'readingReport'
  | 'course'
  | 'piece'
  | 'quiz'
  | 'quizReport'

function melodiesRunning(): boolean {
  const kind = melodiesStore.getState().session?.phase.kind
  return kind !== undefined && kind !== 'done'
}

// Its screens follow its own store, so an end within it leaves the view alone.
const inRoutine = () => routineStore.getState().session !== null

export default function App() {
  const [view, setView] = useState<View>('home')
  const [pianoSheet, setPianoSheet] = useState(false)
  // The preset whose own page the Presets page opens on; null is the list.
  const [presetOpen, setPresetOpen] = useState<string | null>(null)
  const [melodiesSheet, setMelodiesSheet] = useState<PresetId | null>(null)
  // Bumping this remounts the Stage, so Start / Go again always begin a fresh
  // session (start() resets on mount) even from an already-running Stage.
  const [sessionNonce, setSessionNonce] = useState(0)
  const melodiesPhase = useMelodies((s) => s.session?.phase.kind ?? null)
  const routine = useRoutine((s) => s.session)

  // The part last picked, or a guess until there is one.
  const [guess] = useState(() =>
    defaultPart(
      midiAvailable(),
      pianoStorage.state.dailyRecords,
      melodiesStorage.state.dailyRecords,
    ),
  )
  const part = useApp((s) => s.part) ?? guess

  useEffect(() => connectPiano(() => melodiesRunning() || !windowInUse()), [])
  useEffect(() => {
    if (usesMidi(part)) startMidi()
  }, [part])

  // A piano session that reaches its length ends itself (PIANO.md §7.2) —
  // route to the Report when it does, wherever the transition happens. The
  // sheet closes with it so it can never be left stacked over the Report.
  useEffect(() => {
    return pianoStore.subscribe((state, prev) => {
      if (inRoutine()) return
      if (state.report !== null && prev.report === null) {
        setPianoSheet(false)
        setView('report')
      }
    })
  }, [])

  // A reading session ends in its own Report, by its length or by End, and
  // finding a level in what it found. The minutes still buffered are saved
  // first, so the Report's goal line has them.
  useEffect(() => {
    return readingStore.subscribe((state, prev) => {
      const ended =
        (state.report !== null && prev.report === null) ||
        (state.found !== null && prev.found === null)
      if (ended) {
        pianoStore.getState().refreshGoal()
        if (!inRoutine()) setView('readingReport')
      }
    })
  }, [])

  // So does a run in Theory.
  useEffect(() => {
    return quizStore.subscribe((state, prev) => {
      if (state.report !== null && prev.report === null) {
        pianoStore.getState().refreshGoal()
        setView('quizReport')
      }
    })
  }, [])

  // Course shows today's minutes when a progression is over.
  useEffect(() => {
    return courseStore.subscribe(({ session }, prev) => {
      if (session?.phase === 'done' && prev.session?.phase !== 'done') {
        pianoStore.getState().refreshGoal()
      }
    })
  }, [])

  // Some of what it opens needs the keyboard, whichever tab Home is on.
  const startRoutine = (size: SessionSize) => {
    startMidi()
    pianoStore.getState().refreshGoal()
    routineStore.getState().start(size)
  }

  const startReading = () => {
    readingStore.getState().start()
    setView('reading')
  }

  const findLevel = () => {
    readingStore.getState().findLevel()
    setView('reading')
  }

  const endReading = () => {
    readingStore.getState().end()
    if (readingStore.getState().report === null) {
      pianoStore.getState().refreshGoal()
      setView('home')
    }
  }

  const startQuiz = (topic: TopicId) => {
    quizStore.getState().start(topic)
    setView('quiz')
  }

  const endQuiz = () => {
    quizStore.getState().end()
    if (quizStore.getState().report === null) {
      pianoStore.getState().refreshGoal()
      setView('home')
    }
  }

  // Course ends on its own Stage. The minutes are saved before Home reads them.
  const endCourse = () => {
    courseStore.getState().end()
    pianoStore.getState().refreshGoal()
    setView('home')
  }

  const openPiece = (id: string) => {
    void piecesStore.getState().openPiece(id)
    setView('piece')
  }

  // No Report behind it: what was played is saved as minutes, before Home reads
  // them.
  const closePiece = () => {
    piecesStore.getState().close()
    pianoStore.getState().refreshGoal()
    setView('home')
  }

  // Start / restart a piano session with the current config: clear any
  // report, abandon anything still in flight so the Stage can't resume it
  // instead, and remount the Stage so start() deals a fresh session
  // (PIANO.md §7.2). The goal is re-read first: it, or today's minutes, may
  // have moved on the other side since.
  const startPiano = () => {
    setPianoSheet(false)
    const store = pianoStore.getState()
    store.dismissReport()
    store.discardSession()
    store.refreshGoal()
    setSessionNonce((n) => n + 1)
    setView('stage')
  }

  // Show what I know (PIANO.md §5.5), on the active preset. Like Start, it
  // drops a session it is opened over.
  const showKnown = () => {
    setPianoSheet(false)
    pianoStore.getState().dismissReport()
    pianoStore.getState().discardSession()
    knownStore.getState().start()
    if (knownStore.getState().session !== null) setView('known')
  }

  const closeKnown = () => {
    knownStore.getState().close()
    pianoStore.getState().refreshGoal()
    setView('home')
  }

  // The Stage's End button (PIANO.md §7.2, and the MIDI gate's way back,
  // §6.1): a zero-prompt session returns Home, else the Report (which the
  // store just built).
  const endPiano = () => {
    pianoStore.getState().endSession()
    if (pianoStore.getState().report !== null) {
      setView('report')
    } else {
      setView('home')
    }
  }

  // The session sheet pauses the session it's opened over (PIANO.md §7.2):
  // judging stops behind the modal, and closing it without starting resumes
  // the same session — count and tallies intact, a fresh prompt dealt.
  const openPianoSheet = () => {
    if (view === 'stage') pianoStore.getState().pause()
    setPianoSheet(true)
  }

  const openPresets = (id: string | null) => {
    setPresetOpen(id)
    setView('presets')
  }

  const closePianoSheet = () => {
    setPianoSheet(false)
    if (view === 'stage') pianoStore.getState().start()
  }

  const goHomeFromReport = () => {
    pianoStore.getState().dismissReport()
    setView('home')
  }

  if (melodiesPhase !== null) {
    return (
      <Screen narrow>
        {melodiesPhase === 'done' ? <MelodiesReport /> : <MelodiesStage />}
      </Screen>
    )
  }

  if (routine !== null) return <RoutineScreen session={routine} />

  const screen = (() => {
    switch (view) {
      case 'stage':
        // The no-device gate (PIANO.md §6.1) wraps the Stage only; its way
        // out ends the session like the End button, so an unplug is never a
        // dead end. A device coming back remounts the Stage, which resumes
        // the session.
        return (
          <MidiGate onBack={endPiano}>
            <StageView
              key={sessionNonce}
              onEnd={endPiano}
              onOpenSheet={openPianoSheet}
            />
          </MidiGate>
        )
      case 'report':
        return <ReportView onGoAgain={startPiano} onHome={goHomeFromReport} />
      case 'known':
        return (
          <MidiGate onBack={closeKnown}>
            <KnownStage
              onHome={closeKnown}
              onPractice={() => {
                knownStore.getState().close()
                pianoStore.getState().setMode('free')
                startPiano()
              }}
            />
          </MidiGate>
        )
      case 'presets':
        return (
          <Screen>
            <PresetsView
              open={presetOpen}
              onHome={() => setView('home')}
              onStart={startPiano}
              onShowKnown={showKnown}
            />
          </Screen>
        )
      case 'progress':
        return part === 'reading' ? (
          <ReadingProgress onBack={() => setView('home')} />
        ) : (
          <ProgressView
            onBack={() => setView('home')}
            onChordStats={() => setView('chordStats')}
          />
        )
      case 'chordStats':
        return <ChordStatsView onBack={() => setView('progress')} />
      case 'reading':
        return (
          <MidiGate onBack={endReading}>
            <ReadingStage onEnd={endReading} />
          </MidiGate>
        )
      case 'readingReport':
        return (
          <ReadingReport
            onGoAgain={startReading}
            onHome={() => {
              readingStore.getState().dismissReport()
              setView('home')
            }}
          />
        )
      case 'course':
        return (
          <MidiGate onBack={endCourse}>
            <CourseStage onEnd={endCourse} />
          </MidiGate>
        )
      case 'piece':
        // No MIDI gate: a score can be read, and listened to, without one.
        return <PieceStage onEnd={closePiece} />
      case 'quiz':
        return (
          <Screen narrow>
            <QuizStage onEnd={endQuiz} />
          </Screen>
        )
      case 'quizReport':
        return (
          <Screen narrow>
            <QuizReport
              onGoAgain={() => {
                const { report } = quizStore.getState()
                if (report !== null) startQuiz(report.topic.id)
              }}
              onHome={() => {
                quizStore.getState().dismissReport()
                setView('home')
              }}
            />
          </Screen>
        )
      case 'settings':
        return (
          <Screen>
            <Settings
              tab={part === 'melodies' || part === 'theory' ? part : 'piano'}
              onBack={() => setView('home')}
            />
          </Screen>
        )
      case 'home':
        return (
          <Screen>
            <Home
              part={part}
              onSettings={() => setView('settings')}
              onRoutine={startRoutine}
              onStartPiano={startPiano}
              onPianoSheet={openPianoSheet}
              onPresets={openPresets}
              onShowKnown={showKnown}
              onProgress={() => setView('progress')}
              onStartReading={startReading}
              onFindLevel={findLevel}
              onCourse={() => setView('course')}
              onPiece={openPiece}
              onTopic={startQuiz}
              onMelodiesPreset={setMelodiesSheet}
            />
          </Screen>
        )
    }
  })()

  return (
    <>
      {screen}
      {pianoSheet && (
        <PianoSheet
          onStart={startPiano}
          onShowKnown={showKnown}
          onClose={closePianoSheet}
        />
      )}
      {view === 'home' && melodiesSheet !== null && (
        <MelodiesSheet
          presetId={melodiesSheet}
          onClose={() => setMelodiesSheet(null)}
        />
      )}
      {view === 'stage' && <Toasts />}
    </>
  )
}
