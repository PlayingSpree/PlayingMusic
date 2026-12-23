import { useMemo, useState } from 'react'
import { Card, RaisedButton } from '../../shared/ui/ui'
import { cx } from '../../shared/ui/cx'
import {
  presetAbout,
  songInKey,
  type PoolPassEntry,
  type Preset,
} from '../practice'
import {
  ALL_PITCH_CLASSES,
  keyDisplayName,
  voicingLibrary,
  type PitchClass,
} from '../theory'
import { knownOffer } from '../store/knownStore'
import { useLibrary } from '../store/libraryStore'
import {
  practiceStore,
  resolveAppPool,
  usePractice,
} from '../store/practiceStore'
import {
  moveProgress,
  resetProgress,
  undoProgress,
  type ProgressChange,
} from '../store/presetProgress'
import { useSettings } from '../store/settingsStore'
import { SelectField } from './fields'
import { gradeText } from './grades'
import { HandNote, HandTags } from './HandControls'
import { START_LABEL } from './modes'
import { StandingBar } from './PresetList'
import { PageHeader } from './PageHeader'
import { counted, noun, presetModeOf } from './sides'
import { UndoBar } from './UndoBar'

const KEY_OPTIONS = ALL_PITCH_CLASSES.map((pc) => ({
  value: String(pc),
  label: keyDisplayName(pc),
}))

interface Said {
  text: string
  change?: ProgressChange
}

// One preset's own page (PIANO.md §7.7): all of its chords in the order they
// open, each a button for the by-hand control it has (§5.2).
export function PresetPage({
  presetId,
  backLabel,
  onBack,
  onStart,
  onShowKnown,
  onEdit,
  onCopy,
  onDelete,
}: {
  presetId: string
  backLabel: string
  onBack: () => void
  onStart: () => void
  onShowKnown: () => void
  onEdit: (preset: Preset) => void
  onCopy: (preset: Preset) => void
  onDelete: (preset: Preset) => void
}) {
  const side = usePractice((s) => s.side)
  const diatonicKey = usePractice((s) => s.diatonicKey)
  const homeMode = presetModeOf(usePractice((s) => s.mode))
  const progress = usePractice((s) => s.progress)
  const presets = usePractice((s) => s.presets)
  const customRules = useLibrary((s) => s.customRules)
  const customPresets = useLibrary((s) => s.customPresets)
  const [said, setSaid] = useState<Said | null>(null)

  const pool = useMemo(
    () => resolveAppPool(presetId, diatonicKey),
    // Resolved fresh: re-run on anything that moves it, this page's own steps
    // on a preset that isn't the active one included.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [presetId, diatonicKey, progress, presets, customRules, said],
  )
  // Another preset's pool stands in for one of the player's own that can't be
  // played, after an edit to its voicing. That one's chords aren't this one's.
  const preset = presets.find((p) => p.id === presetId) ?? pool.preset
  const playable = pool.presetId === presetId
  const entries = pool.passList()
  const standing = pool.progress
  const own = customPresets.some((p) => p.id === presetId)
  const about = presetAbout(preset, voicingLibrary(customRules))

  // Home's mode, unless it wouldn't play this preset's chords: too few are passed
  // for it, or it has chords of its own, as a real progression has (§6.5).
  const settings = useSettings((s) => s.settings)
  const customProgressions = useLibrary((s) => s.customProgressions)
  const ownChords =
    homeMode === 'songsByEar' ||
    (homeMode === 'song' && songInKey(settings, customProgressions) !== null)
  const mode = ownChords || !pool.canRun(homeMode) ? 'free' : homeMode

  const pick = () => practiceStore.getState().setPreset(presetId)

  const tap = (entry: PoolPassEntry) => {
    const { key, label } = entry
    const benched = entry.unlocked && !entry.setAside
    const moved = moveProgress(presetId, diatonicKey, (from) =>
      benched ? from.setAside(key) : from.open(key),
    )
    if (moved === null) {
      setSaid({ text: `${label} stays: at least 3 are kept in play.` })
      return
    }
    setSaid({
      text: tapText(entry, moved.opened),
      change: moved.change,
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={preset.name} back={backLabel} onBack={onBack} />

      {!playable && (
        <Card className="flex flex-col gap-2 p-5 text-[15px] sm:p-6">
          {about !== preset.name && <p className="text-ink-soft">{about}</p>}
          <p className="font-semibold text-warn">
            ⚠ None of its {noun(side)} can be played this way. Edit it to change
            the voicing or the {noun(side)}.
          </p>
        </Card>
      )}
      {playable && (
        <Card className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex flex-col gap-2">
            {about !== preset.name && (
              <p className="text-[15px] text-ink-soft">{about}</p>
            )}
            {presetId === 'diatonic' && (
              <div className="self-start">
                <SelectField
                  label="Key"
                  value={String(diatonicKey)}
                  options={KEY_OPTIONS}
                  onChange={(value) => {
                    setSaid(null)
                    practiceStore
                      .getState()
                      .setDiatonicKey(Number(value) as PitchClass)
                  }}
                />
              </div>
            )}
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] font-semibold text-ink-soft">
              {standing.passed} of {counted(side, standing.total)} passed
              <StandingBar progress={standing} className="w-40" />
              <HandTags pool={pool} />
              {standing.toNextUnlock > 0 && (
                <span className="font-normal text-ink-muted">
                  pass {standing.toNextUnlock} more to unlock the next
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {entries.map((entry) => (
              <ItemButton
                key={entry.key}
                entry={entry}
                before={pool.openedWith(entry.key)}
                onTap={() => tap(entry)}
              />
            ))}
          </div>
          <HandNote pool={pool} />
          <p className="text-[13px] text-ink-muted">
            In the order they open. Tap one to set it aside: it isn’t asked and
            doesn’t hold up the next. Tap a 💤 to bring it back, or a 🔒 to open
            it now.
          </p>

          <div className="flex flex-wrap gap-3">
            <RaisedButton
              variant="primary"
              size="lg"
              className="min-w-[220px] flex-1"
              onClick={() => {
                pick()
                practiceStore.getState().setMode(mode)
                onStart()
              }}
            >
              {START_LABEL[mode]}
            </RaisedButton>
            {knownOffer(presetId, diatonicKey) !== null && (
              <RaisedButton
                onClick={() => {
                  pick()
                  onShowKnown()
                }}
              >
                ★ Show what I know
              </RaisedButton>
            )}
          </div>
        </Card>
      )}

      <div className="flex flex-wrap gap-2">
        {own && (
          <RaisedButton size="sm" onClick={() => onEdit(preset)}>
            ✎ Edit
          </RaisedButton>
        )}
        {playable && (
          <>
            <RaisedButton size="sm" onClick={() => onCopy(preset)}>
              {own ? 'Copy' : 'Make your own from it'}
            </RaisedButton>
            <RaisedButton
              size="sm"
              variant="outline"
              onClick={() =>
                setSaid({
                  text: `Back to the first ${noun(side)}. The grades stay.`,
                  change: resetProgress(presetId),
                })
              }
            >
              Reset progress
            </RaisedButton>
          </>
        )}
        {own && (
          <RaisedButton
            size="sm"
            variant="outline"
            onClick={() => onDelete(preset)}
          >
            Delete
          </RaisedButton>
        )}
      </div>

      {said !== null && (
        <UndoBar
          text={said.text}
          onUndo={
            said.change &&
            (() =>
              setSaid(
                undoProgress(said.change!)
                  ? null
                  : { text: 'Changed in another window since, so it stays.' },
              ))
          }
        />
      )}
    </div>
  )
}

function tapText(
  { label, unlocked, setAside }: PoolPassEntry,
  opened: readonly string[],
): string {
  if (setAside) return `${label} is back in play.`
  if (!unlocked) {
    const others = opened.filter((name) => name !== label)
    return others.length === 0
      ? `${label} opened.`
      : `${label} opened, with the ${others.length} before it.`
  }
  return opened.length === 0
    ? `${label} set aside.`
    : `${label} set aside. ${opened.join(' and ')} opened in its place.`
}

function ItemButton({
  entry: { label, unlocked, passed, setAside, grade },
  before,
  onTap,
}: {
  entry: PoolPassEntry
  before: number // how many open along with a locked one
  onTap: () => void
}) {
  const state = !unlocked
    ? 'locked'
    : setAside
      ? 'set aside'
      : passed
        ? 'passed'
        : 'new'
  return (
    <button
      type="button"
      onClick={onTap}
      title={
        state === 'locked'
          ? `Open now${before > 0 ? `, with the ${before} before it` : ''}`
          : state === 'set aside'
            ? 'Bring back'
            : 'Set aside'
      }
      aria-label={`${label}, ${state}${grade === null ? '' : `, ${grade}`}`}
      className={cx(
        'inline-flex min-h-9 items-center gap-2 rounded-xl border-2 px-3 py-1.5 text-sm font-semibold',
        state === 'passed'
          ? 'border-muted-border bg-surface text-ink-soft'
          : state === 'new'
            ? 'border-info-border bg-info-tint text-info-light'
            : 'border-dashed border-muted-border text-ink-muted',
      )}
    >
      {state === 'locked' && '🔒 '}
      {state === 'set aside' && '💤 '}
      {label}
      {state === 'new' ? (
        <span>· new</span>
      ) : (
        unlocked &&
        (grade === null ? (
          <span aria-hidden>✓</span>
        ) : (
          <b className={cx('font-extrabold', gradeText(grade))}>{grade}</b>
        ))
      )}
    </button>
  )
}
