import { useMemo } from 'react'
import { knownOffer } from '../store/knownStore'
import { resolveAppPool, usePractice } from '../store/practiceStore'
import { useLibrary } from '../store/libraryStore'
import {
  appStorage,
  localDateKey,
  recordsForSide,
  weekFirstTryDelta,
} from '../storage'
import { MODE_POLICY, type DisplayGrade, type Side } from '../practice'
import { EarLine } from './EarLine'
import { HandNote, HandTags } from './HandControls'
import { SmoothLine } from './SmoothLine'
import { MODE_LABELS, START_LABEL } from './modes'
import { SongLine } from './SongLine'
import { SongsByEarLine } from './SongsByEarLine'
import { counted, noun, presetModeOf, presetModes } from './sides'
import { Card, Chip, RaisedButton, SectionLabel } from '../../shared/ui/ui'
import { cx } from '../../shared/ui/cx'
import { gradeText } from './grades'

// The piano side's Home (PIANO.md §7.1), under the app's switch: the Continue
// card (preset, unlock progress, the "In play" grade row, the mode selector and
// Start), and the Progress button with this week's first-try delta. The goal, the streak and the switch itself are the app's
// (DESIGN.md §2). `onOpenSheet` opens the session sheet for full config
// (preset / mode / length, §7.2), `onPresets` the Presets page (§7.7), on one
// preset's own page when one is named.
// The Continue card is about the *selected preset* — its unlock progress and
// its in-play chords — which is what Learn, free practice and Song draw from.
// Everything on the card is the switched-to side's (§7.1): Chords or Scales
// picks the preset, the pool, the modes and the records the Progress button
// reads.

export function PianoHome({
  onStart,
  onOpenSheet,
  onPresets,
  onShowKnown,
  onProgress,
}: {
  onStart: () => void
  onOpenSheet: () => void
  onPresets: (open: string | null) => void
  onShowKnown: () => void
  onProgress: () => void
}) {
  const side = usePractice((s) => s.side)
  const presets = usePractice((s) => s.presets)
  const presetId = usePractice((s) => s.presetId)
  const mode = usePractice((s) => s.mode)
  const setMode = usePractice((s) => s.setMode)
  const progress = usePractice((s) => s.progress)
  const chordPassStatus = usePractice((s) => s.chordPassStatus)
  const sessionLength = usePractice((s) => s.sessionLength)
  const diatonicKey = usePractice((s) => s.diatonicKey)
  const learnSet = usePractice((s) => s.learnSelection)
  const customRules = useLibrary((s) => s.customRules)

  const presetName = presets.find((p) => p.id === presetId)?.name ?? 'Practice'

  // In-play chips: unlocked chords with their worst-combo grade (§7.1), plus
  // how many are locked. Each grade is the pool's own fold, the
  // figure the pass is judged on (§5.1) — Home re-mounts after every session,
  // so it reflects the latest play. `customRules` in the deps keeps it in step
  // with a library edit.
  const inPlay = useMemo(() => {
    const entries = chordPassStatus()
    const withGrade = (chord: (typeof entries)[number]) => ({
      key: chord.key,
      label: chord.label,
      passed: chord.passed,
      grade: chord.grade,
    })
    const chips = entries
      .filter((chord) => chord.unlocked && !chord.setAside)
      .map(withGrade)
    // Set aside by hand (§5.2): unlocked, but held out of play. Shown beside
    // the row rather than counted as locked — these are chords the player
    // benched and owes themselves, not ones they haven't reached.
    const aside = entries
      .filter((chord) => chord.unlocked && chord.setAside)
      .map(withGrade)
    const locked = entries.filter((chord) => !chord.unlocked).length
    return { chips, aside, locked }
    // chordPassStatus is a stable store method; re-run on preset/progress/lib.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetId, progress, customRules])

  // What the learn loop would deal (§5.4): the chords currently selected — the
  // sheet's picks, which default to the ones not yet passed — and the
  // passed chords that would keep it at three.
  const learnFiller = useMemo(
    () => resolveAppPool(presetId, diatonicKey).fillerLabels(learnSet),
    // The pool is resolved fresh, so re-run on anything that moves it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [presetId, diatonicKey, learnSet, progress, customRules],
  )

  // Which modes have something to deal from this preset (Ear §6.7, Smooth §6.10)?
  // A chip dims when its mode doesn't, and still opens, since the line under it
  // says why.
  const activePool = useMemo(
    () => resolveAppPool(presetId, diatonicKey),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [presetId, diatonicKey, progress, customRules],
  )

  // Show what I know (§5.5): in full on a preset with no progress yet, a small
  // button beside the pool after that, nothing where it has nothing to add.
  const known = useMemo(
    () => knownOffer(presetId, diatonicKey),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [presetId, diatonicKey, progress, customRules],
  )

  // This week's first-try delta, read once per mount. The side's own: a
  // combined figure would move with the mix (§7.1).
  const week = useMemo(
    () =>
      weekFirstTryDelta(
        recordsForSide(appStorage.state.dailyRecords, side),
        localDateKey(new Date()),
      ),
    [side],
  )

  const presetMode = presetModeOf(mode)
  const startPresetMode = () => {
    setMode(presetMode)
    onStart()
  }
  // Each pass opens the next item (§5.1), so this is usually one — more only
  // while items opened by hand crowd the learning window.
  const toNextUnlock = progress.toNextUnlock
  const unlockPct =
    progress.total > 0
      ? Math.round((100 * progress.unlocked) / progress.total)
      : 0

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-3.5 p-6">
        <SectionLabel>Continue</SectionLabel>
        <div className="flex flex-wrap items-center gap-3.5">
          <span className="text-4xl font-extrabold leading-none">
            {presetName}
          </span>
          <RaisedButton
            variant="outline"
            size="sm"
            className="border-card-border"
            onClick={() => onPresets(null)}
          >
            Change ▾
          </RaisedButton>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[15px] text-ink-muted">
          <span className="font-semibold text-ink-soft">
            {progress.unlocked} / {progress.total} {noun(side)} unlocked
          </span>
          <div className="h-2.5 w-full max-w-[280px] overflow-hidden rounded-full bg-track">
            <div
              className="h-full rounded-full bg-info"
              style={{ width: `${unlockPct}%` }}
            />
          </div>
          {toNextUnlock > 0 && (
            <span>pass {toNextUnlock} more to unlock the next</span>
          )}
        </div>

        {known === 'first' && <KnownOffer side={side} onShow={onShowKnown} />}

        <div className="mt-1 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 whitespace-nowrap">
            <SectionLabel>In play</SectionLabel>
            <HandTags pool={activePool} />
            <button
              type="button"
              className="-my-2 py-2 text-[13px] font-bold text-ink-muted"
              onClick={() => onPresets(presetId)}
            >
              All {noun(side)} →
            </button>
            {known === 'later' && (
              <button
                type="button"
                className="-my-2 py-2 text-[13px] font-bold text-ink-muted"
                onClick={onShowKnown}
              >
                ★ Show what I know
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {inPlay.chips.map((chip) => (
              <InPlayChip
                key={chip.key}
                label={chip.label}
                passed={chip.passed}
                grade={chip.grade}
              />
            ))}
            {inPlay.aside.map((chip) => (
              <Chip
                key={chip.key}
                tone="locked"
                className="px-3 py-1.5 text-sm"
              >
                💤 {chip.label}
                {chip.grade !== null && (
                  <b className={cx('font-extrabold', gradeText(chip.grade))}>
                    {chip.grade}
                  </b>
                )}
              </Chip>
            ))}
            {inPlay.locked > 0 && (
              <Chip
                tone="locked"
                className="px-3 py-1.5 text-sm"
                onClick={() => onPresets(presetId)}
              >
                🔒 {inPlay.locked} locked →
              </Chip>
            )}
          </div>
          <HandNote pool={activePool} />
        </div>

        <div className="mt-auto flex flex-wrap gap-2 pt-2 sm:gap-2.5">
          {presetModes(side).map((id) => (
            <Chip
              key={id}
              selected={presetMode === id}
              onClick={() => setMode(id)}
              className={cx(
                'px-3 py-2.5 text-base sm:px-4',
                !activePool.canRun(id) && 'opacity-50',
              )}
            >
              {MODE_LABELS[id]}
            </Chip>
          ))}
          {/* What else a session has: its length and the mode's own settings
              (§7.2). */}
          <RaisedButton
            variant="outline"
            size="sm"
            className="ml-auto border-card-border max-sm:px-2!"
            onClick={onOpenSheet}
          >
            {MODE_POLICY[presetMode].length === 'drafted' &&
              `${sessionLength.value ?? '∞'} ${sessionLength.unit} · `}
            Options ▾
          </RaisedButton>
        </div>

        {/* Learn deals a chosen set plus enough passed chords to make
                three (§5.4), and runs until the set is rehearsed rather than to
                a length — so it says what it will deal. The set
                itself is picked in the sheet. */}
        {presetMode === 'learn' && (
          <p className="text-[15px] text-ink-muted">
            <b className="font-semibold text-ink-soft">
              {counted(side, learnSet.length)} to learn
            </b>
            {learnFiller.length > 0 && <> · with {learnFiller.join(', ')}</>} ·
            runs until all reach D
          </p>
        )}

        {MODE_POLICY[presetMode].byEar && (
          <p className="text-[15px] text-ink-muted">
            <EarLine presetId={presetId} diatonicKey={diatonicKey} />
          </p>
        )}

        {presetMode === 'song' && (
          <p className="text-[15px] text-ink-muted">
            <SongLine />
          </p>
        )}

        {presetMode === 'songsByEar' && (
          <p className="text-[15px] text-ink-muted">
            <SongsByEarLine />
          </p>
        )}

        {MODE_POLICY[presetMode].smooth && (
          <p className="text-[15px] text-ink-muted">
            <SmoothLine presetId={presetId} diatonicKey={diatonicKey} />
          </p>
        )}

        <RaisedButton
          variant="primary"
          size="lg"
          className="w-full"
          disabled={!activePool.canRun(presetMode)}
          onClick={startPresetMode}
        >
          {START_LABEL[presetMode]}
        </RaisedButton>
      </Card>

      <RaisedButton
        variant="raised"
        className="justify-start gap-3 px-5 py-4 text-[17px] font-extrabold text-ink"
        onClick={onProgress}
      >
        📈 Progress
        {week.accuracy !== null && (
          <span className="text-[13px] font-semibold text-primary-light">
            {Math.round(week.accuracy * 100)}% this week
            {week.delta !== null && (week.delta >= 0 ? ' ▲' : ' ▼')}
          </span>
        )}
        <span className="ml-auto text-ink-muted">→</span>
      </RaisedButton>
    </div>
  )
}

// The offer to show what is known already (§5.5), on a preset with no progress
// yet. A line to walk past, never a dialog.
function KnownOffer({ side, onShow }: { side: Side; onShow: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-[14px] border-2 border-info-border bg-info-tint px-4 py-3">
      <span className="min-w-[200px] flex-1 text-[15px] text-ink-soft">
        <b className="font-extrabold text-info-light">
          Know some of these {noun(side)}?
        </b>{' '}
        Play each one once and it counts as passed. Two minutes at most.
      </span>
      <RaisedButton size="sm" onClick={onShow}>
        ★ Show what I know
      </RaisedButton>
    </div>
  )
}

function InPlayChip({
  label,
  passed,
  grade,
}: {
  label: string
  passed: boolean
  grade: DisplayGrade | null
}) {
  // Not passed yet: `new`, played or not (§7.1) — no letter, since what it's
  // waiting on is the pass.
  if (!passed) {
    return (
      <Chip tone="info" className="px-3 py-1.5 text-sm">
        {label} · new
      </Chip>
    )
  }
  return (
    <Chip className="px-3 py-1.5 text-sm">
      {label}
      {grade !== null && (
        <b className={cx('font-extrabold', gradeText(grade))}>{grade}</b>
      )}
    </Chip>
  )
}
