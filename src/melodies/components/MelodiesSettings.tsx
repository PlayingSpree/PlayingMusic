// The Melodies side's settings (MELODIES.md §7.5), a tab of the app's
// Settings: drone and note volume with a test sound to set them by, which
// answers play feedback notes, which parts play and which way they resolve,
// register, the key cue, and reset progress per preset. The daily goal and
// the backup are the app's (DESIGN.md §2).

import { useEffect, useState, type ReactNode } from 'react'
import { sound } from '../audio'
import {
  FEEDBACK_BARS,
  FEEDBACK_SOUNDS,
  MAX_ALTERNATE_EVERY,
  MIXUPS_NAME,
  promptCue,
  RESOLVE_DIRECTIONS,
  TONIC_BASE_MIDI,
} from '../practice'
import {
  practiceStore,
  usePractice,
  useSettings,
  type PracticeRecords,
} from '../store'
import {
  getPreset,
  isBuiltInPresetId,
  MIXUPS_ID,
  PRESETS,
  REGISTER_OCTAVES,
  type PresetId,
} from '../theory'
import { FEEDBACK_SOUND_LABELS, RESOLVE_DIRECTION_LABELS } from './labels'
import { Card, Chip, RaisedButton, SectionLabel } from '../../shared/ui/ui'

const CHIP = 'px-3 py-1.5 text-sm'

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <SectionLabel>{label}</SectionLabel>
      <Card className="flex flex-col gap-4 p-4">{children}</Card>
    </div>
  )
}

export function MelodiesSettings() {
  return (
    <div className="flex flex-col gap-5">
      <SoundSection />
      <FeedbackSection />
      <PracticeSection />
      <ResetSection />
    </div>
  )
}

function Slider({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (value: number) => void
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex justify-between font-semibold">
        {label}
        <span className="text-ink-soft tabular-nums">
          {Math.round(value * 100)}%
        </span>
      </span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 w-full accent-primary"
      />
    </label>
  )
}

// The test sound: the drone on C with 3, 5 and the high 1 taking turns over
// it, until stopped or Settings closes, so the volumes can be set by ear.
const TEST_POSITIONS = [4, 7, 12] as const
const TEST_STEP_MS = 1600

function useTestSound() {
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    if (!testing) return
    let next = 0
    const playNext = () => {
      const position = TEST_POSITIONS[next++ % TEST_POSITIONS.length] ?? 0
      sound.play(TONIC_BASE_MIDI, promptCue([position], 'normal'))
    }
    playNext()
    const timer = setInterval(playNext, TEST_STEP_MS)
    return () => {
      clearInterval(timer)
      sound.silence()
      sound.stopDrone()
    }
  }, [testing])

  // Starting the drone inside the tap is what unlocks audio on iOS (§2).
  const toggle = () => {
    if (!testing) sound.startDrone(TONIC_BASE_MIDI)
    setTesting(!testing)
  }
  return { testing, toggle }
}

function SoundSection() {
  const drone = useSettings((s) => s.settings.droneVolume)
  const note = useSettings((s) => s.settings.noteVolume)
  const update = useSettings((s) => s.update)
  const { testing, toggle } = useTestSound()
  return (
    <Section label="Sound">
      <RaisedButton
        size="sm"
        variant={testing ? 'outline' : 'raised'}
        onClick={toggle}
      >
        {testing ? '■ Stop test sound' : '▶ Test sound'}
      </RaisedButton>
      <Slider
        label="Drone volume"
        value={drone}
        onChange={(droneVolume) => update({ droneVolume })}
      />
      <Slider
        label="Note volume"
        value={note}
        onChange={(noteVolume) => update({ noteVolume })}
      />
    </Section>
  )
}

function Choice<T extends string | number>({
  label,
  choices,
  value,
  name,
  onChange,
}: {
  label: string
  choices: readonly T[]
  value: T
  name: (choice: T) => string
  onChange: (choice: T) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="font-semibold">{label}</span>
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <Chip
            key={choice}
            className={CHIP}
            selected={value === choice}
            onClick={() => onChange(choice)}
          >
            {name(choice)}
          </Chip>
        ))}
      </div>
    </div>
  )
}

// One chip that turns a setting on and off.
function Toggle({
  label,
  on,
  onChange,
}: {
  label: string
  on: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <Chip
      className={CHIP}
      selected={on}
      aria-pressed={on}
      onClick={() => onChange(!on)}
    >
      {label}
    </Chip>
  )
}

const STEP =
  'flex h-9 w-9 items-center justify-center rounded-[12px] border-2 border-muted-border text-lg font-extrabold leading-none text-ink-soft transition-transform active:translate-y-[1px] disabled:opacity-40'

function Stepper({
  label,
  value,
  text,
  canDown,
  canUp,
  onDown,
  onUp,
}: {
  label: string
  value: string
  text: string
  canDown: boolean
  canUp: boolean
  onDown: () => void
  onUp: () => void
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="font-semibold">{label}</span>
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          aria-label={`Decrease ${text}`}
          className={STEP}
          disabled={!canDown}
          onClick={onDown}
        >
          −
        </button>
        <span className="min-w-16 text-center font-semibold tabular-nums">
          {value}
        </span>
        <button
          type="button"
          aria-label={`Increase ${text}`}
          className={STEP}
          disabled={!canUp}
          onClick={onUp}
        >
          +
        </button>
      </div>
    </div>
  )
}

// Which answers play feedback notes, which parts of them play, and which way
// the correct note resolves to the 1 (§6.1). The bar, the resolve (which
// needs the correct note), its direction and the alternate count only show
// while they apply.
function FeedbackSection() {
  const feedback = useSettings((s) => s.settings.feedbackSound)
  const bar = useSettings((s) => s.settings.feedbackBelow)
  const wrong = useSettings((s) => s.settings.feedbackWrong)
  const correct = useSettings((s) => s.settings.feedbackCorrect)
  const resolve = useSettings((s) => s.settings.feedbackResolve)
  const direction = useSettings((s) => s.settings.resolveDirection)
  const every = useSettings((s) => s.settings.alternateEvery)
  const update = useSettings((s) => s.update)
  const resolves = correct && resolve
  return (
    <Section label="Feedback">
      <Choice
        label="Feedback notes after"
        choices={FEEDBACK_SOUNDS}
        value={feedback}
        name={(sound) => FEEDBACK_SOUND_LABELS[sound]}
        onChange={(feedbackSound) => update({ feedbackSound })}
      />
      {feedback === 'below' && (
        <Choice
          label="And right answers graded below"
          choices={FEEDBACK_BARS}
          value={bar}
          name={(grade) => grade}
          onChange={(feedbackBelow) => update({ feedbackBelow })}
        />
      )}
      <div className="flex flex-col gap-2">
        <span className="font-semibold">Feedback plays</span>
        <div className="flex flex-wrap gap-2">
          <Toggle
            label="Wrong note"
            on={wrong}
            onChange={(feedbackWrong) => update({ feedbackWrong })}
          />
          <Toggle
            label="Correct note"
            on={correct}
            onChange={(feedbackCorrect) => update({ feedbackCorrect })}
          />
          {correct && (
            <Toggle
              label="Resolve"
              on={resolve}
              onChange={(feedbackResolve) => update({ feedbackResolve })}
            />
          )}
        </div>
      </div>
      {resolves && (
        <Choice
          label="Resolve to the 1"
          choices={RESOLVE_DIRECTIONS}
          value={direction}
          name={(way) => RESOLVE_DIRECTION_LABELS[way]}
          onChange={(resolveDirection) => update({ resolveDirection })}
        />
      )}
      {resolves && direction === 'alternate' && (
        <Stepper
          label="Switch every"
          value={`${every}`}
          text="switch count"
          canDown={every > 1}
          canUp={every < MAX_ALTERNATE_EVERY}
          onDown={() => update({ alternateEvery: every - 1 })}
          onUp={() => update({ alternateEvery: every + 1 })}
        />
      )}
    </Section>
  )
}

const ON_OFF = ['on', 'off'] as const

function PracticeSection() {
  const register = useSettings((s) => s.settings.register)
  const keyCue = useSettings((s) => s.settings.keyCue)
  const update = useSettings((s) => s.update)
  return (
    <Section label="Practice">
      <Choice
        label="Register"
        choices={REGISTER_OCTAVES}
        value={register}
        name={(octaves) => `${octaves} octave${octaves === 1 ? '' : 's'}`}
        onChange={(octaves) => update({ register: octaves })}
      />
      <Choice
        label="1–5–1 when a key starts"
        choices={ON_OFF}
        value={keyCue ? 'on' : 'off'}
        name={(choice) => (choice === 'on' ? 'On' : 'Off')}
        onChange={(choice) => update({ keyCue: choice === 'on' })}
      />
    </Section>
  )
}

function Confirm({
  message,
  action,
  onConfirm,
  onCancel,
}: {
  message: string
  action: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[16px] border-2 border-danger/40 bg-danger-tint p-3">
      <p className="text-sm font-semibold">{message}</p>
      <div className="flex gap-2">
        <RaisedButton
          size="sm"
          className="flex-1 border-danger! text-danger!"
          onClick={onConfirm}
        >
          {action}
        </RaisedButton>
        <RaisedButton
          size="sm"
          variant="outline"
          className="flex-1"
          onClick={onCancel}
        >
          Cancel
        </RaisedButton>
      </div>
    </div>
  )
}

function ResetSection() {
  const [confirming, setConfirming] = useState<PresetId | null>(null)
  const rows: { id: PresetId; name: string }[] = [
    ...PRESETS,
    { id: MIXUPS_ID, name: MIXUPS_NAME },
  ]
  return (
    <Section label="Reset progress">
      <p className="text-sm text-ink-soft">
        A reset relocks a preset to its starting degrees and clears its grades,
        stars and mix-ups; Mix-ups has nothing to relock. Daily time and streaks
        stay.
      </p>
      {rows.map(({ id, name }) => (
        <ResetRow
          key={id}
          id={id}
          name={name}
          confirming={confirming === id}
          onAsk={() => setConfirming(id)}
          onDone={() => setConfirming(null)}
        />
      ))}
    </Section>
  )
}

// Where a preset stands, or null when a reset has nothing to clear.
function resetStatus(records: PracticeRecords, id: PresetId): string | null {
  if (!isBuiltInPresetId(id)) {
    return records.presetStats[id] ? 'Grades and mix-ups' : null
  }
  const progress = records.presetProgress[id]
  return progress
    ? `${progress.unlockedCount} / ${getPreset(id).order.length} unlocked · ${progress.passed.length} passed`
    : null
}

function ResetRow({
  id,
  name,
  confirming,
  onAsk,
  onDone,
}: {
  id: PresetId
  name: string
  confirming: boolean
  onAsk: () => void
  onDone: () => void
}) {
  const status = usePractice((s) => resetStatus(s.records, id))
  if (confirming) {
    const what = isBuiltInPresetId(id)
      ? 'Its unlocks, passes and stats'
      : 'Its stats'
    return (
      <Confirm
        message={`Reset ${name}? ${what} start over.`}
        action="Reset"
        onConfirm={() => {
          practiceStore.getState().resetPreset(id)
          onDone()
        }}
        onCancel={onDone}
      />
    )
  }
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex flex-col">
        <span className="font-extrabold">{name}</span>
        <span className="text-sm text-ink-muted">
          {status ?? 'Not started'}
        </span>
      </div>
      <RaisedButton
        size="sm"
        variant="outline"
        disabled={status === null}
        onClick={onAsk}
      >
        Reset
      </RaisedButton>
    </div>
  )
}
