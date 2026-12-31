import { useEffect } from 'react'
import { useApp } from '../../shared/appStore'
import { cx } from '../../shared/ui/cx'
import { Chip, RaisedButton } from '../../shared/ui/ui'
import {
  effectiveLength,
  MODE_POLICY,
  SONG_STEPS,
  songInKey,
  type SessionMode,
  type HabitWords,
  type Side,
} from '../practice'
import { keyName } from '../theory'
import {
  practiceStore,
  usePractice,
  type EarPreview,
} from '../store/practiceStore'
import { useLibrary } from '../store/libraryStore'
import { useSettings } from '../store/settingsStore'
import { FindCard } from './FindCard'
import { KeyboardView } from './KeyboardView'
import { MODE_LABELS } from './modes'
import { loadStaff } from './loadStaff'
import { PromptCard } from './PromptCard'
import { noun } from './sides'

// The in-session Stage (§7.3). Practice pauses on unmount (leaving the Stage,
// or a remount for a fresh session) and deals a prompt on mount. The prompt
// area / keyboard get their full restyle in a later phase.
export function StageView({
  onEnd,
  onOpenSheet,
}: {
  onEnd: () => void
  onOpenSheet: (() => void) | null // none in the routine (§6.13)
}) {
  useEffect(() => {
    practiceStore.getState().start()
    return () => practiceStore.getState().pause()
  }, [])
  // A song by ear would play on to nobody in a hidden tab (§6.7): it waits, and
  // the ready gate brings it back. Only what is running here is paused, so a
  // sheet open over it stays in charge.
  useEffect(() => {
    let left = false
    const onChange = () => {
      const store = practiceStore.getState()
      if (document.visibilityState === 'hidden') {
        left = store.find !== null
        if (left) store.pause()
      } else if (left) {
        left = false
        store.start()
      }
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])
  const staffEnabled = useSettings((s) => s.settings.staffEnabled)
  useEffect(() => {
    if (staffEnabled) loadStaff().catch(() => {})
  }, [staffEnabled])

  const side = usePractice((s) => s.side)
  const presets = usePractice((s) => s.presets)
  const presetId = usePractice((s) => s.presetId)
  const mode = usePractice((s) => s.mode)
  const awaitingReady = usePractice((s) => s.awaitingReady)
  const ready = usePractice((s) => s.ready)
  const earPreview = usePractice((s) => s.earPreview)
  const watchFor = usePractice((s) => s.watchFor)
  const done = usePractice((s) => s.done)
  const sessionLength = usePractice((s) => s.sessionLength)
  const sessionActiveMs = usePractice((s) => s.sessionActiveMs)
  const progress = usePractice((s) => s.progress)
  const learnProgress = usePractice((s) => s.learnProgress)
  const song = usePractice((s) => s.song)
  const songStep = usePractice((s) => s.songsByEar.step)
  const goal = usePractice((s) => s.goal)
  const settings = useSettings((s) => s.settings)
  // Paused, there is no song: name the one that will count in.
  const customProgressions = useLibrary((s) => s.customProgressions)
  const inKey =
    song === null ? songInKey(settings, customProgressions) : song.inKey
  const goalMinutes = useApp((s) => s.goalMinutes)
  const inRoutine = usePractice((s) => s.inRoutine)

  // The routine's easy start has no preset behind it — it draws what is already
  // passed, in whichever preset (§5.3) — so the label names the pool rather than
  // a preset that isn't governing anything.
  // Nor do a real progression (§6.5) and songs by ear (§6.7).
  const presetName =
    mode === 'daily'
      ? `Known ${noun(side)}`
      : mode === 'songsByEar'
        ? `With ${SONG_STEPS[songStep]?.adds}`
        : ((mode === 'song' ? inKey?.progression.name : undefined) ??
          presets.find((p) => p.id === presetId)?.name ??
          'Practice')
  const modeLabel = MODE_LABELS[mode]
  // The length applies to the practice modes (§7.2): prompts count reps,
  // minutes count active time. ∞ has no
  // length to fill, so the bar tracks today's goal minutes instead — the one
  // thing still on a clock in an endless session (§7.3). Learn has no length at
  // all: its bar fills with the chords of its set that are rehearsed (§5.4),
  // which is the thing that actually ends it. Which length is in force is the
  // store's rule too, so both read the one function rather than each deciding.
  const learning = MODE_POLICY[mode].hasLearnLoop
  const length = effectiveLength(mode, sessionLength, inRoutine)
  const limit = learning
    ? (learnProgress.total ?? 0) || null
    : length.value !== null && length.value > 0
      ? length.value
      : null
  const timed = !learning && length.unit === 'minutes'
  const bounded = limit !== null
  // Minutes read as whole minutes played; the bar keeps the sub-minute detail
  // so it still creeps forward inside one.
  const elapsed = learning
    ? learnProgress.rehearsed
    : timed
      ? Math.floor(sessionActiveMs / 60_000)
      : done
  const filled = learning
    ? learnProgress.rehearsed
    : timed
      ? sessionActiveMs / 60_000
      : done
  const pct =
    limit !== null
      ? Math.min(100, (100 * filled) / limit)
      : Math.min(100, (100 * goal.todayMinutes) / Math.max(1, goalMinutes))
  // A clock-paced session has no rep count or length to report (§6.5).
  // Nor has a thing of the routine: its minutes are on the routine's own bar
  // (§6.13), and the day's beside them would read as another count of them.
  const counted = !MODE_POLICY[mode].clockPaced && !inRoutine
  const goalMet = goal.todayMinutes >= goalMinutes

  return (
    <main className="flex min-h-screen flex-col bg-surface text-ink">
      <header
        className={cx(
          'flex items-center gap-3.5 px-6 py-4',
          // Their chips are too many for a phone.
          (mode === 'song' || learning) && 'flex-wrap',
        )}
      >
        {onOpenSheet === null ? (
          <span className="font-semibold text-ink-soft">
            {mode === 'daily' ? presetName : `${modeLabel} · ${presetName}`}
          </span>
        ) : (
          <RaisedButton variant="raised" size="sm" onClick={onOpenSheet}>
            {presetName} · {modeLabel} ▾
          </RaisedButton>
        )}

        {counted && (
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-track">
            <div
              className={cx(
                'h-full rounded-full',
                bounded || goalMet ? 'bg-primary' : 'bg-info',
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
        {counted && (
          <span className="text-sm font-semibold tabular-nums text-ink-muted">
            {learning
              ? `✓ ${elapsed} / ${limit ?? 0} rehearsed`
              : bounded
                ? timed
                  ? `⏱ ${elapsed} / ${limit} min`
                  : `${elapsed} / ${limit}`
                : done}
          </span>
        )}
        {/* ∞ has no length to run out, so the streak does the pacing (§7.3):
            today's active minutes against the daily goal (§7.6). It advances
            as the buffered active time flushes — only while actually playing,
            which is what the goal measures. */}
        {counted && !bounded && (
          <span className="text-sm font-semibold tabular-nums text-ink-muted">
            {goalMet
              ? '🔥 Streak safe'
              : `🔥 ${Math.floor(goal.todayMinutes)} / ${goalMinutes} min`}
          </span>
        )}
        {learning && (
          <>
            {/* The set itself, so the loop's remaining work is legible without
                counting reps: a rehearsed chord is ticked off (§5.4). Filler
                chords aren't here — they're company, not the goal. */}
            {learnProgress.chords.map((chord) => (
              <Chip
                key={chord.key}
                selected={chord.rehearsed}
                className="px-3 py-1.5 text-[13px]"
              >
                {chord.rehearsed && <span aria-hidden>✓</span>}
                {chord.label}
              </Chip>
            ))}
            <span className="flex items-center gap-1.5 text-sm font-semibold text-ink-muted">
              🔓{' '}
              <b className="text-info-light">
                {progress.unlocked}/{progress.total}
              </b>
            </span>
          </>
        )}
        {mode === 'song' && (
          <>
            {inKey !== null && (
              <Chip className="px-3 py-1.5 text-[13px]">
                {keyName(inKey.key, inKey.progression.mode)}
              </Chip>
            )}
            <Chip className="px-3 py-1.5 text-[13px]">
              ♩ = {settings.songTempoBpm}
            </Chip>
            <Chip className="px-3 py-1.5 text-[13px]">
              loop {song ? `${song.loopIndex + 1} / ${song.loops}` : 1}
            </Chip>
            <span className="flex-1" />
          </>
        )}

        <RaisedButton
          variant="outline"
          size="sm"
          className="ml-auto"
          onClick={onEnd}
        >
          End
        </RaisedButton>
      </header>

      <div className="flex flex-1 items-center justify-center px-6 py-8">
        {awaitingReady ? (
          <ReadyPanel
            side={side}
            mode={mode}
            preview={earPreview}
            watchFor={watchFor}
            onReady={ready}
          />
        ) : mode === 'songsByEar' ? (
          <FindCard />
        ) : (
          <PromptCard />
        )}
      </div>

      <footer className="px-4 pb-8">
        <KeyboardView />
      </footer>
    </main>
  )
}

// The §7.3 ready gate: a Practice session's first prompt waits here, so the
// time-to-correct it records is the time to *play* the chord, not the time to
// walk up to the keyboard. The whole panel is the tap target (any note answers
// it too, via the store) and the keyboard below stays live for warming up.
function ReadyPanel({
  side,
  mode,
  preview,
  watchFor,
  onReady,
}: {
  side: Side
  mode: SessionMode
  preview: EarPreview | null
  watchFor: readonly HabitWords[]
  onReady: () => void
}) {
  return (
    <button
      type="button"
      onClick={onReady}
      className="flex w-full max-w-2xl flex-col items-center gap-3 rounded-[20px] border-2 border-dashed border-muted-border px-8 py-14 text-center transition-colors hover:border-primary"
    >
      <span className="text-5xl font-extrabold tracking-tight sm:text-6xl">
        Ready?
      </span>
      <span className="text-lg text-ink-muted">
        {mode === 'songsByEar'
          ? 'Tap here or play any note to start. You hear the key, then a song of four chords. Find them one by one: single keys are free, so hunt for the bass.'
          : MODE_POLICY[mode].byEar
            ? 'Tap here or play any note to start. You hear the bass, then the chord: play it back on that bass.'
            : `Tap here or play any note — the timer starts with the first ${noun(side, 1)}.`}
      </span>
      {preview !== null && <EarSamples preview={preview} />}
      {watchFor.length > 0 && <WatchFor habits={watchFor} />}
    </button>
  )
}

// The wrong notes that keep coming back on what is about to be dealt (§6.4):
// said here, before the clock, and never at the prompt itself.
function WatchFor({ habits }: { habits: readonly HabitWords[] }) {
  return (
    <span className="mt-4 flex flex-col items-center gap-1.5 text-lg text-ink-soft">
      <span className="text-sm font-bold text-warn">Watch for</span>
      {habits.map(({ name, reminder }) => (
        <span key={`${name} ${reminder}`}>
          <b className="text-ink">{name}:</b> {reminder}
        </span>
      ))}
    </span>
  )
}

// What Ear is about to deal, played once by name while the gate is up (§7.3),
// the one sounding now lit.
function EarSamples({
  preview: { samples, playing },
}: {
  preview: EarPreview
}) {
  return (
    <span className="mt-4 flex flex-wrap justify-center gap-2.5">
      {samples.map(({ name, inversion }, index) => (
        <span
          key={`${name} ${inversion}`}
          aria-current={index === playing}
          className={cx(
            'flex flex-col justify-center rounded-[14px] border-2 px-4 py-2 text-xl font-bold transition-colors',
            index === playing
              ? 'border-info bg-info-tint text-info-light'
              : 'border-card-border text-ink-muted',
          )}
        >
          {name}
          {inversion !== null && (
            <span className="text-xs font-semibold">{inversion}</span>
          )}
        </span>
      ))}
    </span>
  )
}
