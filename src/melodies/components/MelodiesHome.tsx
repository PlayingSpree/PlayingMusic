// The Melodies side's Home (MELODIES.md §7.1), under the app's switch: a tab
// per mode, each with one card per preset showing that mode's ratings: Notes
// its letter grades, Speed its stars, Melody its melody grade. Tapping an open
// card opens its session sheet in the tab's mode; a card whose mode is still
// locked says what opens it. Notes ends on Mix-ups, built from the recent
// confusions. The goal, the streak and Settings are the app's (DESIGN.md §2).

import type { ReactNode } from 'react'
import {
  buildMixups,
  freshProgress,
  isModeOpen,
  MELODY_OPENS_AT,
  melodyGrade,
  mixupPairCount,
  MIXUPS_MIN_PAIRS,
  MIXUPS_NAME,
  MODES,
  presetGrade,
  presetStar,
  starOf,
  statsOf,
  windowGrade,
  type Grade,
  type Mode,
  type Star,
} from '../practice'
import { practiceStore, usePractice } from '../store'
import {
  degreeLabel,
  isBuiltInPresetId,
  MIXUPS_ID,
  PRESETS,
  type Preset,
  type PresetId,
} from '../theory'
import { cx } from '../../shared/ui/cx'
import { gradeLabel, gradeText, MODE_LABELS, STAR_TEXT } from './labels'
import { Card, Tabs } from '../../shared/ui/ui'

export function MelodiesHome({
  onOpen,
}: {
  onOpen: (presetId: PresetId) => void
}) {
  // The open tab is the session sheet's remembered mode (§7.1).
  const mode = usePractice((s) => s.lastOptions.mode)

  return (
    <div className="flex flex-col gap-5">
      <Tabs
        tabs={MODES.map((id) => ({ id, label: MODE_LABELS[id] }))}
        value={mode}
        onChange={(id) => practiceStore.getState().chooseMode(id)}
      />
      <div className="grid gap-5 md:grid-cols-2">
        {PRESETS.map((preset) => (
          <PresetCard
            key={preset.id}
            preset={preset}
            mode={mode}
            onOpen={() => onOpen(preset.id)}
          />
        ))}
        {mode === 'notes' && <MixupsCard onOpen={() => onOpen(MIXUPS_ID)} />}
      </div>
    </div>
  )
}

function GradeMark({ grade }: { grade: Grade | null }) {
  return <span className={gradeText(grade)}>{gradeLabel(grade)}</span>
}

// A star, an empty one for rated without a star, or "—" for not yet rated.
function StarMark({ star }: { star: Star | 'none' | null }) {
  if (star === null) return <span className="text-ink-soft">—</span>
  if (star === 'none') return <span className="text-ink-faint">☆</span>
  return <span className={STAR_TEXT[star]}>★</span>
}

// Mix-ups (§4): Notes only, its degrees built from the recent confusions as
// they stand, so they can change between sessions; its detail names the pairs
// they come from. Locked until enough different pairs have been mixed up.
function MixupsCard({ onOpen }: { onOpen: () => void }) {
  const confusions = usePractice((s) => s.records.confusions)
  const mixups = buildMixups(confusions)
  if (mixups === null) {
    const pairs = Math.min(mixupPairCount(confusions), MIXUPS_MIN_PAIRS)
    return (
      <Card className="flex items-center justify-between gap-3 p-4 opacity-60">
        <div className="flex flex-col">
          <span className="text-xl font-extrabold">{MIXUPS_NAME}</span>
          <span className="text-sm font-semibold text-ink-muted">
            {`Mix up ${MIXUPS_MIN_PAIRS} different pairs · ${pairs} / ${MIXUPS_MIN_PAIRS}`}
          </span>
        </div>
        <span className="text-3xl font-extrabold">🔒</span>
      </Card>
    )
  }
  return (
    <PresetCard
      preset={mixups.preset}
      mode="notes"
      detail={mixups.pairs
        .map(({ low, high }) => `${degreeLabel(low)}↔${degreeLabel(high)}`)
        .join(' · ')}
      onOpen={onOpen}
    />
  )
}

function PresetCard({
  preset,
  mode,
  detail: detailOverride,
  onOpen,
}: {
  preset: Preset
  mode: Mode
  // In place of the mode's own detail line.
  detail?: string
  onOpen: () => void
}) {
  const stats = usePractice((s) => statsOf(s.records.presetStats, preset.id))
  // Defaulted outside the selector: a fresh object per call would re-render
  // forever. Mix-ups keeps no progress: everything open, nothing passed.
  const progress =
    usePractice((s) =>
      isBuiltInPresetId(preset.id)
        ? s.records.presetProgress[preset.id]
        : undefined,
    ) ?? freshProgress(preset)
  const open = isModeOpen(preset, progress, mode)
  const passed = progress.passed.length
  const total = preset.order.length

  let rating: ReactNode
  let detail: string
  switch (mode) {
    case 'notes':
      rating = <GradeMark grade={presetGrade(preset, progress, stats)} />
      detail = `${passed} / ${total} passed`
      break
    case 'speed':
      rating = <StarMark star={presetStar(preset, stats)} />
      detail = `${
        preset.order.filter((d) => starOf(stats[d].speedTimesMs) !== null)
          .length
      } / ${total} starred`
      break
    case 'melody': {
      const melodies = progress.melodyOutcomes
      rating = <GradeMark grade={melodyGrade(progress)} />
      detail =
        melodies.length === 0
          ? 'No melodies yet'
          : `${melodies.filter(Boolean).length} / ${melodies.length} clean`
      break
    }
  }
  if (detailOverride !== undefined) detail = detailOverride
  if (!open) {
    rating = '🔒'
    detail =
      mode === 'speed'
        ? `Pass all ${total} in Notes · ${passed} / ${total}`
        : `Pass ${MELODY_OPENS_AT} in Notes · ${Math.min(passed, MELODY_OPENS_AT)} / ${MELODY_OPENS_AT}`
  }

  const card = (
    <Card className={cx('flex flex-col gap-3 p-4', !open && 'opacity-60')}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-xl font-extrabold">{preset.name}</span>
          <span className="text-sm font-semibold text-ink-muted">{detail}</span>
        </div>
        <span className="text-3xl font-extrabold">{rating}</span>
      </div>
      <div className="flex justify-between gap-1">
        {preset.order.map((degree, i) => (
          <DegreeCell
            key={degree}
            label={degreeLabel(degree)}
            mode={mode}
            unlocked={i < progress.unlockedCount}
            passed={progress.passed.includes(degree)}
            grade={windowGrade(stats[degree].outcomes)}
            star={starOf(stats[degree].speedTimesMs)}
          />
        ))}
      </div>
    </Card>
  )
  if (!open) return card
  return (
    <button
      type="button"
      onClick={onOpen}
      className="text-left transition-transform active:translate-y-[2px]"
    >
      {card}
    </button>
  )
}

// One degree on a card, rated the way the tab rates: Notes its letter grade
// (locked ones show a lock), Speed its star, Melody whether it has passed —
// the degrees melodies are made from.
function DegreeCell({
  label,
  mode,
  unlocked,
  passed,
  grade,
  star,
}: {
  label: string
  mode: Mode
  unlocked: boolean
  passed: boolean
  grade: Grade | null
  star: Star | null
}) {
  const lit = mode === 'speed' || (mode === 'melody' ? passed : unlocked)
  return (
    <div
      className={cx(
        'flex flex-1 flex-col items-center rounded-lg py-1',
        mode !== 'speed' && passed && 'bg-primary-tint',
      )}
    >
      <span
        className={cx('font-extrabold', lit ? 'text-ink' : 'text-ink-faint')}
      >
        {label}
      </span>
      {mode === 'notes' && (
        <span
          className={cx(
            'text-sm font-bold',
            unlocked ? gradeText(grade) : 'text-ink-faint',
          )}
        >
          {unlocked ? gradeLabel(grade) : '🔒'}
        </span>
      )}
      {mode === 'speed' && (
        <span
          className={cx('text-sm', star ? STAR_TEXT[star] : 'text-ink-faint')}
        >
          {star ? '★' : '☆'}
        </span>
      )}
    </div>
  )
}
