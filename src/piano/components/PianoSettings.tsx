import {
  CHORD_NAME_SIZES,
  LEARNING_AT_ONCE,
  MAX_DELAY_MS,
  type ChordNameSize,
} from '../practice'
import { useSettings } from '../store/settingsStore'
import { practiceStore } from '../store/practiceStore'
import { DevicePicker } from './DevicePicker'
import { ChordHandChips, FingeringToggle, ScaleHandChips } from './HandControls'
import { Card, Chip, Stepper, Toggle } from '../../shared/ui/ui'
import { cx } from '../../shared/ui/cx'

// The piano side's settings (PIANO.md §7.6), a tab of the app's Settings,
// grouped into cards: Sound / Notation / Matching & timing / Unlocks. The
// daily goal and the backup are the app's (DESIGN.md §2), and the presets have a page of their own (§7.7). Mode sub-settings and the session
// length live in the session sheet (§7.2), not here.

export function PianoSettings() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 text-sm font-semibold text-ink-soft">
        MIDI keyboard
        <DevicePicker />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <SoundSection />
        <NotationSection />
        <MatchingSection />
        <UnlocksSection />
      </div>
    </div>
  )
}

function SettingsCard({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <Card className="flex flex-col gap-3 p-[18px]" aria-label={title}>
      <div>
        <b className="text-base">{title}</b>
        {hint && <div className="text-xs text-ink-muted">{hint}</div>}
      </div>
      {children}
    </Card>
  )
}

function Row({
  label,
  disabled = false,
  children,
}: {
  label: string
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <div
      className={cx(
        'flex min-h-8 items-center justify-between gap-3 text-[15px] font-semibold',
        disabled ? 'text-ink-faint' : 'text-ink-soft',
      )}
    >
      <span>{label}</span>
      {children}
    </div>
  )
}

function SoundSection() {
  const settings = useSettings((s) => s.settings)
  const update = useSettings((s) => s.update)
  return (
    <SettingsCard title="Sound" hint="misses are always silent">
      <Row label="Chime on correct">
        <Toggle
          checked={settings.chimeEnabled}
          onChange={(v) => update({ chimeEnabled: v })}
          aria-label="Chime on correct"
        />
      </Row>
      <Row label="Piano sound on key press">
        <Toggle
          checked={settings.pianoSoundEnabled}
          onChange={(v) => update({ pianoSoundEnabled: v })}
          aria-label="Piano sound on key press"
        />
      </Row>
    </SettingsCard>
  )
}

const NAME_SIZE_LABEL: Record<ChordNameSize, string> = {
  sm: 'S',
  md: 'M',
  lg: 'L',
  xl: 'XL',
}

function NotationSection() {
  const settings = useSettings((s) => s.settings)
  const update = useSettings((s) => s.update)
  return (
    <SettingsCard
      title="Notation"
      hint="the keyboard carries practice — staff is optional"
    >
      <Row label="Show staff notation">
        <Toggle
          checked={settings.staffEnabled}
          onChange={(v) => update({ staffEnabled: v })}
          aria-label="Show staff notation"
        />
      </Row>
      <Row label="Key signature (chord root / scale key)">
        <Toggle
          checked={settings.staffKeyEnabled}
          onChange={(v) => update({ staffKeyEnabled: v })}
          aria-label="Key signature"
        />
      </Row>
      <Row label="Random sharp or flat names">
        <Toggle
          checked={settings.randomRootNames}
          onChange={(v) => update({ randomRootNames: v })}
          aria-label="Random sharp or flat names"
        />
      </Row>
      <p className="text-xs text-ink-muted">
        Asks a chord on a black key as D♯ min one time and E♭ min another — one
        record either way
      </p>
      <Row label="Chord name size">
        <div className="flex gap-1.5">
          {CHORD_NAME_SIZES.map((size) => (
            <Chip
              key={size}
              selected={settings.chordNameSize === size}
              onClick={() => update({ chordNameSize: size })}
              className="px-2.5 py-1 text-[13px]"
            >
              {NAME_SIZE_LABEL[size]}
            </Chip>
          ))}
        </div>
      </Row>
      <Row label="Chord hand">
        <ChordHandChips />
      </Row>
      <Row label="Scale hand">
        <ScaleHandChips />
      </Row>
      <Row label="Show scale fingering">
        <FingeringToggle />
      </Row>
    </SettingsCard>
  )
}

function MatchingSection() {
  const settings = useSettings((s) => s.settings)
  const update = useSettings((s) => s.update)
  return (
    <SettingsCard
      title="Matching & timing"
      hint="how strictly attempts are judged"
    >
      <Row label="Allow octave doubling">
        <Toggle
          checked={settings.allowOctaveDoubling}
          onChange={(v) => update({ allowOctaveDoubling: v })}
          aria-label="Allow octave doubling"
        />
      </Row>
      <Row label="Strict extra notes">
        <Toggle
          checked={settings.strictExtraNotes}
          onChange={(v) => update({ strictExtraNotes: v })}
          aria-label="Strict extra notes"
        />
      </Row>
      <Row label="Judgment delay">
        <Stepper
          label="judgment delay"
          value={`${settings.judgmentDelayMs} ms`}
          decDisabled={settings.judgmentDelayMs <= 0}
          incDisabled={settings.judgmentDelayMs >= MAX_DELAY_MS}
          onDecrement={() =>
            update({ judgmentDelayMs: settings.judgmentDelayMs - 50 })
          }
          onIncrement={() =>
            update({ judgmentDelayMs: settings.judgmentDelayMs + 50 })
          }
        />
      </Row>
      <Row label="Auto-advance delay">
        <Stepper
          label="auto-advance delay"
          value={`${settings.autoAdvanceMs} ms`}
          decDisabled={settings.autoAdvanceMs <= 0}
          incDisabled={settings.autoAdvanceMs >= MAX_DELAY_MS}
          onDecrement={() =>
            update({ autoAdvanceMs: settings.autoAdvanceMs - 50 })
          }
          onIncrement={() =>
            update({ autoAdvanceMs: settings.autoAdvanceMs + 50 })
          }
        />
      </Row>
      <p className="text-xs text-ink-muted">
        Doubling and extra notes are for chords — scales are matched exactly,
        and a scale run never stalls
      </p>
    </SettingsCard>
  )
}

function UnlocksSection() {
  const settings = useSettings((s) => s.settings)
  const update = useSettings((s) => s.update)
  return (
    <SettingsCard title="Unlocks">
      <Row label="New items at once">
        <div className="flex gap-1.5">
          {LEARNING_AT_ONCE.map((count) => (
            <Chip
              key={count}
              selected={settings.learningAtOnce === count}
              onClick={() => {
                update({ learningAtOnce: count })
                practiceStore.getState().refreshLearningWindow()
              }}
              className="px-2.5 py-1 text-[13px]"
            >
              {count}
            </Chip>
          ))}
        </div>
      </Row>
      <p className="text-xs text-ink-muted">
        How many unlocked items wait on their pass at once — each pass unlocks
        the next
      </p>
      <Row label="Unlock in circle-of-fifths order">
        <Toggle
          checked={settings.unlockByFifths}
          onChange={(v) => {
            update({ unlockByFifths: v })
            practiceStore.getState().refreshUnlockOrder()
          }}
          aria-label="Unlock in circle-of-fifths order"
        />
      </Row>
      <p className="text-xs text-ink-muted">
        C → G → D → A … for root-ordered chord pools; diatonic and custom lists
        keep their own order, and scales always open by key signature
      </p>
      <Row label="New unlocks wait for the next session">
        <Toggle
          checked={settings.holdNewUnlocks}
          onChange={(v) => update({ holdNewUnlocks: v })}
          aria-label="New unlocks wait for the next session"
        />
      </Row>
      <p className="text-xs text-ink-muted">
        A session keeps the pool it started with; off, newly unlocked items join
        the drill at once
      </p>
    </SettingsCard>
  )
}
