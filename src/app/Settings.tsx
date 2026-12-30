// Settings (DESIGN.md §2): what is the whole app's first — the daily goal, the
// note volume and one backup of everything — then each side's own settings
// behind a tab, and Theory's. Reached from Home only, so nothing here runs mid-session.

import { useEffect, useRef, useState } from 'react'
import { PianoSettings } from '../piano/components/PianoSettings'
import { TheorySettings } from '../piano/components/TheorySettings'
import { startMidi } from '../piano/midiInput'
import {
  appStorage as pianoStorage,
  pieceFiles,
  piecesStorage,
} from '../piano/storage'
import { MelodiesSettings } from '../melodies/components/MelodiesSettings'
import { appStorage as melodiesStorage } from '../melodies/storage'
import { MAX_GOAL_MINUTES } from '../shared/appState'
import { appStore, useApp } from '../shared/appStore'
import { playNotes, silenceNotes } from '../shared/audio/playNotes'
import { localDateKey } from '../shared/days'
import { Card, RaisedButton, Slider, Stepper, Tabs } from '../shared/ui/ui'
import { saveFile } from '../shared/ui/saveFile'
import {
  exportAppBackup,
  parseAppBackup,
  type AppBackup,
  type AppBackupResult,
} from './backup'
import { goalDown, goalUp } from './goalSteps'
import { restoreBackup, restoredGoal } from './restore'

type Tab = 'piano' | 'melodies' | 'theory'

const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'piano', label: 'Chords & scales' },
  { id: 'melodies', label: 'Melodies' },
  { id: 'theory', label: 'Theory' },
]

export function Settings({
  tab: open,
  onBack,
}: {
  tab: Tab
  onBack: () => void
}) {
  // Opens on the side Home was on; looking at the other here doesn't switch
  // Home.
  const [tab, setTab] = useState<Tab>(open)
  // The piano tab shows the device picker, which needs the keyboard asked for.
  useEffect(() => {
    if (tab === 'piano') startMidi()
  }, [tab])

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center gap-3.5">
        <RaisedButton variant="outline" size="sm" onClick={onBack}>
          ← Home
        </RaisedButton>
        <h1 className="text-2xl font-extrabold">Settings</h1>
      </header>
      <GoalSection />
      <VolumeSection />
      <BackupSection />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'piano' && <PianoSettings />}
      {tab === 'melodies' && <MelodiesSettings />}
      {tab === 'theory' && <TheorySettings />}
    </div>
  )
}

function GoalSection() {
  const goal = useApp((s) => s.goalMinutes)
  const setGoal = useApp((s) => s.setGoalMinutes)
  return (
    <Card
      aria-label="Daily goal"
      className="flex items-center justify-between gap-3 p-[18px]"
    >
      <div>
        <b className="text-base">Daily goal</b>
        <div className="text-xs text-ink-muted">
          Chords, scales, reading, Course, pieces, melodies and theory all count
        </div>
      </div>
      <Stepper
        label="daily goal"
        value={`${goal} min`}
        decDisabled={goal <= 1}
        incDisabled={goal >= MAX_GOAL_MINUTES}
        onDecrement={() => setGoal(goalDown(goal))}
        onIncrement={() => setGoal(goalUp(goal))}
      />
    </Card>
  )
}

// One chord as Ear would play it, to set the volume by.
const TEST_CHORD = [48, 52, 55, 59].map((midi) => ({
  midi,
  atMs: 0,
  durationMs: 1500,
}))

function VolumeSection() {
  const volume = useApp((s) => s.noteVolume)
  const setVolume = useApp((s) => s.setNoteVolume)
  useEffect(() => silenceNotes, [])
  return (
    <Card aria-label="Note volume" className="flex flex-col gap-3 p-[18px]">
      <Slider label="Note volume" value={volume} onChange={setVolume} />
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-ink-muted">
          The notes the app plays for you, in Ear, Reading, Course, Pieces,
          Melodies and Theory
        </span>
        <RaisedButton size="sm" onClick={() => playNotes(TEST_CHORD)}>
          ▶ Test
        </RaisedButton>
      </div>
    </Card>
  )
}

// A restore is two steps: picking a file shows what it holds, and only the
// explicit Replace overwrites this browser's progress — then the page
// reloads, since every store took its copy of the state at startup.
function BackupSection() {
  const fileInput = useRef<HTMLInputElement>(null)
  const [parsed, setParsed] = useState<AppBackupResult | null>(null)
  const [writeFailed, setWriteFailed] = useState(false)
  const [piecesLeftOut, setPiecesLeftOut] = useState(false)
  const [restoring, setRestoring] = useState(false)

  const backUp = async () => {
    const now = new Date()
    const { json, complete } = await exportAppBackup(
      appStore.getState(),
      pianoStorage.state,
      melodiesStorage.state,
      piecesStorage.state,
      pieceFiles,
      now,
    )
    setPiecesLeftOut(!complete)
    await saveFile(json, `playingmusic-backup-${localDateKey(now)}.json`)
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setWriteFailed(false)
    setParsed(parseAppBackup(await file.text()))
  }

  const restore = async (backup: AppBackup) => {
    setRestoring(true)
    if (await restoreBackup(backup)) window.location.reload()
    else {
      setRestoring(false)
      setWriteFailed(true)
    }
  }

  return (
    <Card aria-label="Backup" className="flex flex-col gap-3 p-[18px]">
      <div>
        <b className="text-base">Backup</b>
        <div className="text-xs text-ink-muted">
          Progress lives only in this browser. Files from PlayingChord and
          PlayingMelodies restore too, each its own side.
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <RaisedButton size="sm" onClick={() => void backUp()}>
          Back up everything
        </RaisedButton>
        <RaisedButton
          size="sm"
          variant="outline"
          onClick={() => fileInput.current?.click()}
        >
          Restore backup…
        </RaisedButton>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-label="Restore backup file"
          onChange={(e) => {
            void onFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
      {piecesLeftOut && (
        <p className="text-sm text-danger">
          ✘ This browser can’t read your pieces right now, so the backup is
          without them. Everything else is in it.
        </p>
      )}
      {parsed && !parsed.ok && (
        <p className="text-sm text-danger">✘ {parsed.error}</p>
      )}
      {parsed?.ok && (
        <div className="flex flex-col gap-3 rounded-[16px] border-2 border-danger/40 bg-danger-tint p-3 text-sm">
          <p className="font-semibold">{describeBackup(parsed.backup)}</p>
          <p>{describeRestore(parsed.backup)}</p>
          <div className="flex gap-2">
            <RaisedButton
              size="sm"
              className="border-danger! text-danger!"
              disabled={restoring}
              onClick={() => void restore(parsed.backup)}
            >
              Replace &amp; reload
            </RaisedButton>
            <RaisedButton
              size="sm"
              variant="outline"
              onClick={() => setParsed(null)}
            >
              Cancel
            </RaisedButton>
          </div>
          {writeFailed && (
            <p className="text-danger">
              ✘ Couldn’t save to this browser’s storage — nothing was changed.
            </p>
          )}
        </div>
      )}
    </Card>
  )
}

function describeBackup(backup: AppBackup): string {
  const { exportedAt, piano, melodies, pieces } = backup
  const when =
    exportedAt === null ? '' : ` from ${new Date(exportedAt).toLocaleString()}`
  const days = (count: number) => `${count} day${count === 1 ? '' : 's'}`
  const parts = [
    piano &&
      `chords, scales, reading & Course: ${days(Object.keys(piano.dailyRecords).length)}`,
    melodies && `melodies: ${days(Object.keys(melodies.dailyRecords).length)}`,
    pieces && `pieces: ${pieces.state.pieces.length}`,
  ].filter(Boolean)
  return `Backup${when} — ${parts.join(' · ')}.`
}

function describeRestore(backup: AppBackup): string {
  const { piano, melodies, pieces } = backup
  const goalNow = appStore.getState().goalMinutes
  const goal = restoredGoal(backup, goalNow, {
    piano: pianoStorage.state,
    melodies: melodiesStorage.state,
  })
  const goalLine =
    goal === goalNow ? '' : ` The daily goal becomes ${goal} min.`
  if (piano && melodies) {
    return (
      (pieces
        ? 'Restoring replaces all progress, settings, custom presets and pieces in this browser.'
        : 'Restoring replaces all progress, settings and custom presets in this browser. The file holds no pieces, so yours stay as they are.') +
      goalLine
    )
  }
  const sides = piano
    ? 'Restoring replaces the Chords, Scales, Reading, Course and Theory progress, settings and custom presets in this browser. Pieces and Melodies stay as they are.'
    : 'Restoring replaces the Melodies progress and settings in this browser. Chords, Scales, Reading, Course, Pieces and Theory stay as they are.'
  return sides + goalLine
}
