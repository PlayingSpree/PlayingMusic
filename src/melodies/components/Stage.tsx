// The Stage (MELODIES.md §7.3): the session's progress, replay and quit on
// top; in the middle what the session wants now — listening, an answer,
// Melody's slots — or the feedback on the last answer;
// the pad at the bottom, in reach of the thumb. While the app is in the
// background the session pauses, and a cover over all but the top bar waits
// for Resume (§6).

import { useEffect } from 'react'
import {
  unlockedDegrees,
  type CueSlot,
  type SessionAnswer,
  type SessionPhase,
  type SessionState,
} from '../practice'
import { practiceStore, usePractice } from '../store'
import { degreeLabel, type Degree } from '../theory'
import { cx } from '../../shared/ui/cx'
import { formatMinutes } from './labels'
import { Pad, type KeyMark } from './Pad'
import { RaisedButton } from '../../shared/ui/ui'

// Whether a prompt is open, or held open by a pause.
function promptOpen(phase: SessionPhase): boolean {
  if (phase.kind === 'paused') return promptOpen(phase.from)
  return (
    phase.kind === 'answering' ||
    (phase.kind === 'settling' && phase.held !== undefined)
  )
}

function progressText({ setup, answers, phase, activity }: SessionState) {
  const { length } = setup
  if (length.kind === 'minutes') {
    const left = Math.max(0, length.minutes - activity.activeMs / 60_000)
    return `${formatMinutes(left)} min left`
  }
  const current = answers.length + (promptOpen(phase) ? 1 : 0)
  return `${current} / ${length.count}`
}

// The pad's marks after a Notes or Speed answer: the tapped key right or
// wrong, and on a miss the key it should have been.
function keyMarks(answer: SessionAnswer): Partial<Record<Degree, KeyMark>> {
  const played = answer.played[0]
  const tapped = answer.tapped[0]
  if (played === undefined) return {}
  if (answer.correct) return { [played]: 'right' }
  return {
    ...(tapped === undefined ? {} : { [tapped]: 'wrong' }),
    [played]: 'answer',
  }
}

// Melody's slots: filled as the player taps; once checked, each right or
// wrong with the correct degree under a miss. During feedback the slot whose
// note is sounding lights up, and while the correct take plays a wrong slot
// shows the right degree (§6.3).
function Slots({
  count,
  filled,
  answer,
  lit,
}: {
  count: number
  filled: readonly Degree[]
  answer: SessionAnswer | null
  lit: CueSlot | null
}) {
  return (
    <div className="flex justify-center gap-2">
      {Array.from({ length: count }, (_, i) => {
        const played = answer?.played[i]
        const lights = lit?.index === i
        const showsPlayed = lights && lit?.take === 'played'
        const right = showsPlayed || answer?.slots[i]
        const degree = answer
          ? showsPlayed
            ? played
            : answer.tapped[i]
          : filled[i]
        return (
          <div key={i} className="flex flex-col items-center gap-1">
            <div
              className={cx(
                'flex h-14 w-12 items-center justify-center rounded-xl border-2 text-xl font-extrabold transition-transform',
                lights && 'z-10 scale-110 shadow-glow ring-4 ring-ink',
                answer === null &&
                  degree === undefined &&
                  'border-dashed border-muted-border',
                answer === null &&
                  degree !== undefined &&
                  'border-card-border bg-card',
                right === true &&
                  'border-primary bg-primary-tint text-primary-light',
                right === false && 'border-danger bg-danger-tint text-danger',
              )}
            >
              {degree === undefined ? '' : degreeLabel(degree)}
            </div>
            <span className="h-5 text-sm font-bold text-primary-light">
              {answer?.slots[i] === false && played !== undefined
                ? degreeLabel(played)
                : ''}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function Status({
  session,
  soundingSlot,
}: {
  session: SessionState
  soundingSlot: CueSlot | null
}) {
  const { phase, setup } = session
  const { mode } = setup.options

  // Under the paused cover.
  if (phase.kind === 'paused') return null

  if (phase.kind === 'settling') {
    return <p className="text-xl font-bold text-ink-muted">Listen…</p>
  }

  if (mode === 'melody') {
    const count =
      phase.kind === 'answering' || phase.kind === 'feedback'
        ? phase.prompt.length
        : 0
    return (
      <Slots
        count={count}
        filled={phase.kind === 'answering' ? phase.slots : []}
        answer={phase.kind === 'feedback' ? phase.answer : null}
        lit={phase.kind === 'feedback' ? soundingSlot : null}
      />
    )
  }

  // Numbers only: the correct degree ✓, and on a miss the tapped one ✗
  // before it — just ✗ for a Speed timeout.
  if (phase.kind === 'feedback') {
    const { answer } = phase
    const played = answer.played[0]
    const tapped = answer.tapped[0]
    return (
      <p className="flex items-baseline gap-8 text-5xl font-extrabold">
        {!answer.correct && (
          <span className="text-danger">
            ✗{tapped === undefined ? '' : ` ${degreeLabel(tapped)}`}
          </span>
        )}
        {played !== undefined && (
          <span className="text-primary-light">✓ {degreeLabel(played)}</span>
        )}
      </p>
    )
  }

  // No countdown in Speed: the limit still holds, but a draining bar pulled
  // the eye off the pad (§7.3).
  return <p className="text-xl font-bold text-ink-soft">Which degree?</p>
}

function PausedCover({ onResume }: { onResume: () => void }) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-6 bg-surface/90 backdrop-blur-sm">
      <p className="text-3xl font-extrabold">Paused</p>
      <RaisedButton variant="primary" size="lg" onClick={onResume}>
        ▶ Resume
      </RaisedButton>
    </div>
  )
}

export function Stage() {
  const session = usePractice((s) => s.session)
  const sounding = usePractice((s) => s.sounding)
  const soundingSlot = usePractice((s) => s.soundingSlot)

  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'hidden') {
        practiceStore.getState().pause()
      }
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])

  if (session === null) return null
  const { tap, undo, replay, resume, end } = practiceStore.getState()
  const { setup, phase, practice } = session
  const { preset, options } = setup

  const answering = phase.kind === 'answering'
  const marks =
    phase.kind === 'feedback' && options.mode !== 'melody'
      ? keyMarks(phase.answer)
      : {}

  return (
    <div className="flex min-h-full flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <RaisedButton variant="outline" size="sm" onClick={end}>
          Quit
        </RaisedButton>
        <span className="font-bold text-ink-soft tabular-nums">
          {progressText(session)}
        </span>
        <RaisedButton size="sm" onClick={replay} disabled={!answering}>
          ↻ Replay
        </RaisedButton>
      </div>

      <div className="relative flex flex-1 flex-col gap-4">
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <Status session={session} soundingSlot={soundingSlot} />
        </div>

        {options.mode === 'melody' && (
          <div className="flex justify-end">
            <RaisedButton
              size="sm"
              onClick={undo}
              disabled={!answering || phase.slots.length === 0}
            >
              ⌫ Undo
            </RaisedButton>
          </div>
        )}

        <Pad
          inPreset={new Set(preset.order)}
          unlocked={new Set(unlockedDegrees(preset, practice.progress))}
          marks={marks}
          sounding={sounding}
          onTap={tap}
        />

        {phase.kind === 'paused' && <PausedCover onResume={resume} />}
      </div>
    </div>
  )
}
