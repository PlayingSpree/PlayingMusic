import { useEffect, useMemo, useState } from 'react'
import {
  practiceStore,
  resolveAppPool,
  usePractice,
} from '../store/practiceStore'
import { knownOffer } from '../store/knownStore'
import { settingsStore, useSettings } from '../store/settingsStore'
import { useLibrary } from '../store/libraryStore'
import {
  MAX_SONG_TEMPO_BPM,
  MIN_SONG_TEMPO_BPM,
  MODE_POLICY,
  SESSION_MINUTE_LENGTHS,
  SESSION_PROMPT_LENGTHS,
  SONG_STEPS,
  SONG_CHORD_COUNTS,
  SONG_PROGRESSIONS,
  songInKey,
  type ChordHandPick,
  type SessionLength,
  type SessionLengthUnit,
  type SessionMode,
  type Side,
} from '../practice'
import {
  ALL_PITCH_CLASSES,
  keyDisplayName,
  keyName,
  type OwnProgression,
  type PitchClass,
} from '../theory'
import { Chip, RaisedButton, SectionLabel, Toggle } from '../../shared/ui/ui'
import { EarLine } from './EarLine'
import { SmoothLine } from './SmoothLine'
import { MODE_LABELS } from './modes'
import { ChordHandChips, FingeringToggle, ScaleHandChips } from './HandControls'
import { PresetList } from './PresetList'
import { ProgressionEditor } from './ProgressionEditor'
import { SongsByEarLine } from './SongsByEarLine'
import { counted, noun, Noun, presetModeOf, presetModes } from './sides'
import { cx } from '../../shared/ui/cx'

// The session sheet (PIANO.md §7.2): a modal over Home or the Stage holding
// everything that defines a session — preset, mode with its inline
// sub-settings (§7.3), and length.
//
// The picks are a *draft*: nothing reaches the practice store until Start,
// which discards whatever session was running and begins a new one with the
// chosen config. Closing without starting leaves the session it was opened
// over exactly as it was (the caller paused it, and resumes it on close).
// Song's settings (progression, key, tempo …) are the exception — they're
// persisted preferences that apply from the next beat or progression (§7.3),
// not session config, so they keep writing straight through to settings.
// The sheet stays on the side Home is switched to (§7.1): its presets and
// modes are that side's, and changing side means going back Home. Daily
// practice isn't drafted here — it has no preset and one persisted setting,
// so Home starts it from its own card and Settings holds its cap (§7.1).
// Length values per unit (§7.2), ∞ last in both. A unit switch rather than
// one long row: prompts and minutes answer different questions ("give me 20
// reps" vs "give me 10 minutes") and mixing them in a single row of chips
// makes neither readable.
const LENGTH_VALUES: Record<SessionLengthUnit, (number | null)[]> = {
  prompts: [...SESSION_PROMPT_LENGTHS, null],
  minutes: [...SESSION_MINUTE_LENGTHS, null],
}

const UNITS: { id: SessionLengthUnit; label: string }[] = [
  { id: 'prompts', label: 'Prompts' },
  { id: 'minutes', label: 'Minutes' },
]

interface Draft {
  presetId: string
  diatonicKey: PitchClass
  mode: SessionMode
  sessionLength: SessionLength
  worstOnly: boolean
  // The learn loop's chords (§5.4), as poolChordKeys. Re-derived from the
  // drafted preset whenever that changes — the keys of one preset mean nothing
  // in another.
  learnSelection: readonly string[]
}

export function SessionSheet({
  onStart,
  onShowKnown,
  onClose,
}: {
  onStart: () => void
  onShowKnown: () => void
  onClose: () => void
}) {
  const side = usePractice((s) => s.side)
  const presets = usePractice((s) => s.presets)
  const [draft, setDraft] = useState<Draft>(() => {
    const state = practiceStore.getState()
    return {
      presetId: state.presetId,
      diatonicKey: state.diatonicKey,
      // Opened over a daily session, the draft starts on free practice.
      mode: presetModeOf(state.mode),
      sessionLength: state.sessionLength,
      worstOnly: state.worstOnly,
      learnSelection: state.learnSelection,
    }
  })
  // A progression being written takes the sheet's place (§6.5); null is a new
  // one. The draft waits behind it.
  const [writing, setWriting] = useState<OwnProgression | null | undefined>()
  // So does the list of presets while one is picked (§7.7).
  const [picking, setPicking] = useState(false)
  const patch = (fields: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...fields }))
  // Changing the drafted preset invalidates the learn set with it (§5.4): the
  // keys name chords in a pool that is no longer the one being configured, so
  // the picker reopens on the new preset's default.
  const patchPreset = (fields: Partial<Draft>) =>
    setDraft((current) => {
      const next = { ...current, ...fields }
      return {
        ...next,
        learnSelection: resolveAppPool(
          next.presetId,
          next.diatonicKey,
        ).defaultLearnSet(),
      }
    })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (picking) setPicking(false)
      else if (writing === undefined) onClose()
      else setWriting(undefined)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, picking, writing])

  // Commit the draft, then hand off to the caller's start (which remounts the
  // Stage). The in-flight session is discarded first so the setters below are
  // pure config — they can't deal a prompt into a session that's ending.
  const start = () => {
    const store = practiceStore.getState()
    store.discardSession()
    store.setPreset(draft.presetId)
    store.setDiatonicKey(draft.diatonicKey)
    store.setMode(draft.mode)
    store.setSessionLength(draft.sessionLength)
    store.setWorstOnly(draft.worstOnly)
    store.setLearnSelection(draft.learnSelection)
    onStart()
  }

  // The learn loop needs something to finish (§5.4); an empty set would end
  // the session on its first rep.
  // Ear and Smooth need enough passed chords of the right kind (§6.7, §6.10).
  // Asked of the drafted preset; a chip dims when its mode can't run, and still
  // opens to say why.
  const draftPool = useMemo(
    () => resolveAppPool(draft.presetId, draft.diatonicKey),
    [draft.presetId, draft.diatonicKey],
  )
  const { hasLearnLoop, byEar, smooth } = MODE_POLICY[draft.mode]
  const startable =
    (!hasLearnLoop || draft.learnSelection.length > 0) &&
    draftPool.canRun(draft.mode)

  const activePreset = presets.find((p) => p.id === draft.presetId)

  // A preset's first use often starts here, so what Home offers for one with no
  // progress is offered for the drafted one too (§5.5).
  const untouched = useMemo(
    () => knownOffer(draft.presetId, draft.diatonicKey) === 'first',
    [draft.presetId, draft.diatonicKey],
  )
  const showKnown = () => {
    const store = practiceStore.getState()
    store.discardSession()
    store.setPreset(draft.presetId)
    store.setDiatonicKey(draft.diatonicKey)
    onShowKnown()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a0c1a]/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Session"
    >
      {/* Backdrop click closes. */}
      <button
        type="button"
        aria-hidden
        tabIndex={-1}
        // A stray click must not throw away a progression being written.
        onClick={writing === undefined ? onClose : undefined}
        className="absolute inset-0 cursor-default"
      />
      <div className="relative flex max-h-full w-[420px] max-w-full flex-col gap-4 overflow-y-auto rounded-[22px] border-2 border-card-border bg-card p-6 text-ink shadow-hard-lg">
        {writing !== undefined ? (
          <ProgressionEditor
            own={writing}
            onClose={() => setWriting(undefined)}
          />
        ) : picking ? (
          <>
            <div className="flex items-center">
              <b className="text-[22px] font-extrabold">Pick a preset</b>
              <RaisedButton
                variant="outline"
                size="sm"
                className="ml-auto"
                aria-label="Back to the session"
                onClick={() => setPicking(false)}
              >
                ✕
              </RaisedButton>
            </div>
            <PresetList
              selected={draft.presetId}
              shown={draft.presetId}
              diatonicKey={draft.diatonicKey}
              onPick={(presetId) => {
                if (presetId !== draft.presetId) patchPreset({ presetId })
                setPicking(false)
              }}
            />
          </>
        ) : (
          <>
            <div className="flex items-center">
              <b className="text-[22px] font-extrabold">Session</b>
              <RaisedButton
                variant="outline"
                size="sm"
                className="ml-auto"
                onClick={onClose}
              >
                ✕
              </RaisedButton>
            </div>

            <div className="flex flex-col gap-1.5">
              <SectionLabel>Preset</SectionLabel>
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-label={`Preset: ${activePreset?.name}`}
                  onClick={() => setPicking(true)}
                  className={cx(
                    SELECT_CLASS,
                    'flex items-center gap-2 text-left',
                  )}
                >
                  <span className="min-w-0 flex-1">{activePreset?.name}</span>
                  <span aria-hidden>▾</span>
                </button>
                {/* The built-in one follows it; one of the player's own has a
                    key of its own. */}
                {draft.presetId === 'diatonic' && (
                  <select
                    value={draft.diatonicKey}
                    onChange={(e) =>
                      patchPreset({ diatonicKey: Number(e.target.value) })
                    }
                    aria-label="Key"
                    className={SELECT_CLASS}
                  >
                    {ALL_PITCH_CLASSES.map((pc) => (
                      <option key={pc} value={pc}>
                        {keyDisplayName(pc)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {untouched && (
                <button
                  type="button"
                  onClick={showKnown}
                  className="rounded-[14px] border-2 border-info-border bg-info-tint px-3.5 py-2 text-left text-[14px] text-ink-soft"
                >
                  Know some of these?{' '}
                  <b className="font-extrabold text-info-light">
                    ★ Show what I know
                  </b>
                </button>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <SectionLabel>Mode</SectionLabel>
              <div className="flex flex-wrap overflow-hidden rounded-[14px] border-2 border-card-border">
                {presetModes(side).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => patch({ mode: id })}
                    className={cx(
                      'grow basis-1/4 whitespace-nowrap px-1.5 py-2.5 text-[13px] transition-colors',
                      draft.mode === id
                        ? 'bg-primary font-extrabold text-primary-ink'
                        : 'font-semibold text-ink-muted hover:text-ink-soft',
                      !draftPool.canRun(id) && 'opacity-50',
                    )}
                  >
                    {MODE_LABELS[id]}
                  </button>
                ))}
              </div>
              {MODE_POLICY[draft.mode].hasLearnLoop && (
                <LearnSetPicker
                  side={side}
                  presetId={draft.presetId}
                  diatonicKey={draft.diatonicKey}
                  selection={draft.learnSelection}
                  onChange={(learnSelection) => patch({ learnSelection })}
                />
              )}
              {MODE_POLICY[draft.mode].supportsWorstOnly && (
                <WorstOnlyRow
                  side={side}
                  presetId={draft.presetId}
                  diatonicKey={draft.diatonicKey}
                  value={draft.worstOnly}
                  onChange={(worstOnly) => patch({ worstOnly })}
                />
              )}
              {draft.mode === 'song' && <SongSettings onWrite={setWriting} />}
              {draft.mode === 'songsByEar' && <SongStepPicker />}
              {byEar && (
                <p className="mt-1 text-[13px] text-ink-muted">
                  <EarLine
                    presetId={draft.presetId}
                    diatonicKey={draft.diatonicKey}
                  />
                </p>
              )}
              {smooth && (
                <p className="mt-1 text-[13px] text-ink-muted">
                  <SmoothLine
                    presetId={draft.presetId}
                    diatonicKey={draft.diatonicKey}
                  />
                </p>
              )}
              {/* The hand chords are asked of (§3.3), in the modes that ask one. */}
              {side === 'chords' && MODE_POLICY[draft.mode].asksHand && (
                <ChordHandRow
                  presetId={draft.presetId}
                  diatonicKey={draft.diatonicKey}
                />
              )}
              {/* Every scale mode: the hand runs are dealt for, and whether the
              prompt's fingering line and a shown run's thumb marks show
              (§6.6, §7.3). */}
              {side === 'scales' && (
                <>
                  <SettingRow label="Hand">
                    <ScaleHandChips />
                  </SettingRow>
                  <SettingRow label="Show fingering">
                    <FingeringToggle />
                  </SettingRow>
                </>
              )}
            </div>

            {/* Song runs until ended and Learn runs until its set is rehearsed
            (§5.4), so the length is for free practice, the modes
            by ear and Smooth — those that draft one, per the policy. */}
            {MODE_POLICY[draft.mode].length === 'drafted' && (
              <div className="flex flex-col gap-1.5">
                <SectionLabel>Length</SectionLabel>
                <div className="flex overflow-hidden rounded-[14px] border-2 border-card-border">
                  {UNITS.map((unit) => (
                    <button
                      key={unit.id}
                      type="button"
                      onClick={() =>
                        patch({
                          sessionLength: {
                            unit: unit.id,
                            // Switching unit keeps ∞ but can't keep a number —
                            // 20 prompts is not 20 minutes. Fall to the middle
                            // value of the new unit, which is also its default.
                            value:
                              draft.sessionLength.value === null
                                ? null
                                : (LENGTH_VALUES[unit.id][1] ?? null),
                          },
                        })
                      }
                      className={cx(
                        'flex-1 py-2 text-[14px] transition-colors',
                        draft.sessionLength.unit === unit.id
                          ? 'bg-info font-extrabold text-primary-ink'
                          : 'font-semibold text-ink-muted hover:text-ink-soft',
                      )}
                    >
                      {unit.label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  {LENGTH_VALUES[draft.sessionLength.unit].map((value) => (
                    <Chip
                      key={value ?? '∞'}
                      selected={draft.sessionLength.value === value}
                      onClick={() =>
                        patch({
                          sessionLength: {
                            unit: draft.sessionLength.unit,
                            value,
                          },
                        })
                      }
                      className="px-3.5 py-1.5 text-sm"
                    >
                      {value ?? '∞'}
                    </Chip>
                  ))}
                </div>
              </div>
            )}

            <RaisedButton
              autoFocus
              variant="primary"
              size="lg"
              className="w-full"
              disabled={!startable}
              onClick={start}
            >
              Start ▶
            </RaisedButton>
          </>
        )}
      </div>
    </div>
  )
}

// The learn loop's chord set (§5.4). Every chord in play in the drafted preset
// is offered; the ones not yet passed come pre-ticked, because "learn the new
// ones" is what the mode is for and picking them by hand every time would be
// busywork. Read of the *draft* preset, like WorstOnlyRow — the sheet's picks
// don't reach the store until Start.
//
// A one- or two-chord set is fine to pick: the loop deals passed chords
// alongside it to keep three in play (§5.4), and the line below says which,
// so the pool is never a surprise on the Stage.
function LearnSetPicker({
  side,
  presetId,
  diatonicKey,
  selection,
  onChange,
}: {
  side: Side
  presetId: string
  diatonicKey: PitchClass
  selection: readonly string[]
  onChange: (next: readonly string[]) => void
}) {
  const choices = useMemo(
    () => resolveAppPool(presetId, diatonicKey).learnChoices(),
    [presetId, diatonicKey],
  )
  const filler = useMemo(
    () => resolveAppPool(presetId, diatonicKey).fillerLabels(selection),
    [presetId, diatonicKey, selection],
  )
  const picked = new Set(selection)
  // Kept in the pool's unlock order however they were ticked, so the set reads
  // the same way the In play row does.
  const toggle = (key: string) =>
    onChange(
      choices
        .filter((c) => (c.key === key ? !picked.has(key) : picked.has(c.key)))
        .map((c) => c.key),
    )

  return (
    <div className="mt-1 flex flex-col gap-2">
      <SectionLabel>{Noun(side)} to learn</SectionLabel>
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <Chip
            key={choice.key}
            selected={picked.has(choice.key)}
            onClick={() => toggle(choice.key)}
            className="px-3 py-1.5 text-sm"
          >
            {choice.label}
            {!choice.passed && (
              <span className="text-[11px] font-bold uppercase tracking-wide text-info-light">
                new
              </span>
            )}
          </Chip>
        ))}
      </div>
      <p className="text-[13px] text-ink-muted">
        {selection.length === 0 ? (
          `Pick at least one ${noun(side, 1)} to learn.`
        ) : (
          <>
            Runs until{' '}
            <b className="font-semibold text-ink-soft">
              {selection.length === 1
                ? `this ${noun(side, 1)}`
                : `all ${counted(side, selection.length)}`}
            </b>{' '}
            {selection.length === 1 ? 'reaches' : 'reach'} D this session
            {filler.length > 0 && <> · dealt with {filler.join(', ')}</>}.
          </>
        )}
      </p>
    </div>
  )
}

// Off and unavailable when the drafted preset has no weak spots to drill
// (§5): everything unlocked is passed and nothing was ever missed, so the
// toggle would only fall back to the full pool. Asked of the *draft* preset,
// not the store's active one, and recomputed from the persisted records each
// time the picks change — the sheet is opened before a session deals anything.
function WorstOnlyRow({
  side,
  presetId,
  diatonicKey,
  value,
  onChange,
}: {
  side: Side
  presetId: string
  diatonicKey: PitchClass
  value: boolean
  onChange: (next: boolean) => void
}) {
  // Would the toggle have anything to narrow to (§5)? Asked of the *drafted*
  // preset, and of the hand picked further down the sheet, whose misses are its
  // own (§3.3, §3.6).
  const hand = useSettings(({ settings }) =>
    side === 'chords' ? settings.chordHand : settings.scaleHand,
  )
  const canDrill = useMemo(
    () => resolveAppPool(presetId, diatonicKey).worstOnly().length > 0,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [presetId, diatonicKey, hand],
  )
  const disabled = !canDrill && !value
  return (
    <SettingRow label={`Worst ${noun(side)} only`} disabled={disabled}>
      <Toggle
        checked={value}
        onChange={onChange}
        disabled={disabled}
        aria-label={`Worst ${noun(side)} only`}
      />
    </SettingRow>
  )
}

// What the songs by ear are made of (§6.7). They grow by themselves, so this is
// for jumping ahead or back, and saved like Song's settings below.
function SongStepPicker() {
  const step = usePractice((s) => s.songsByEar.step)
  const setSongStep = usePractice((s) => s.setSongStep)
  return (
    <div className="mt-1 flex flex-col gap-2">
      <SectionLabel>Songs with</SectionLabel>
      <div className="flex flex-wrap gap-2">
        {SONG_STEPS.map(({ adds }, index) => (
          <Chip
            key={adds}
            selected={index <= step}
            onClick={() => setSongStep(index)}
            className="px-3 py-1.5 text-sm"
          >
            {index > 0 && '+ '}
            {adds}
          </Chip>
        ))}
      </div>
      <p className="text-[13px] text-ink-muted">
        <SongsByEarLine />
      </p>
    </div>
  )
}

const RANDOM_CHORDS = 'random'

function SongSettings({
  onWrite,
}: {
  onWrite: (own: OwnProgression | null) => void
}) {
  const settings = useSettings((s) => s.settings)
  const customProgressions = useLibrary((s) => s.customProgressions)
  const {
    songTempoBpm: tempo,
    songChordCount: chordCount,
    songShowExample: showExample,
  } = settings
  const inKey = songInKey(settings, customProgressions)
  const own = customProgressions.find((p) => p.id === inKey?.progression.id)
  const update = settingsStore.getState().update

  return (
    <div className="mt-1 flex flex-col gap-2.5">
      <SettingRow label="Play">
        <select
          value={inKey?.progression.id ?? RANDOM_CHORDS}
          onChange={(e) => {
            const id = e.target.value
            // One of the player's own starts in the key it was written in.
            const picked = customProgressions.find((p) => p.id === id)
            update({
              songProgression: id === RANDOM_CHORDS ? null : id,
              ...(picked && { songKey: picked.key }),
            })
          }}
          aria-label="Progression"
          className={SMALL_SELECT_CLASS}
        >
          <option value={RANDOM_CHORDS}>Random chords</option>
          {customProgressions.length > 0 && (
            <optgroup label="Yours">
              {customProgressions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          )}
          {(['major', 'minor'] as const).map((mode) => (
            <optgroup key={mode} label={`In ${mode}`}>
              {SONG_PROGRESSIONS.filter((p) => p.mode === mode).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </SettingRow>
      <div className="flex justify-end gap-2">
        {own !== undefined && (
          <WriteButton onClick={() => onWrite(own)}>✎ Edit</WriteButton>
        )}
        <WriteButton onClick={() => onWrite(null)}>+ Your own</WriteButton>
      </div>
      {inKey !== null && (
        <>
          <SettingRow label="Key">
            <select
              value={inKey.key}
              onChange={(e) => update({ songKey: Number(e.target.value) })}
              aria-label="Song key"
              className={SMALL_SELECT_CLASS}
            >
              {ALL_PITCH_CLASSES.map((pc) => (
                <option key={pc} value={pc}>
                  {keyName(pc, inKey.progression.mode)}
                </option>
              ))}
            </select>
          </SettingRow>
          <SettingRow label="Move through the keys">
            <Toggle
              checked={settings.songKeyMoves}
              onChange={(v) => update({ songKeyMoves: v })}
              aria-label="Move through the keys"
            />
          </SettingRow>
        </>
      )}
      <SettingRow label="Tempo">
        <TempoField
          tempo={tempo}
          onChange={(bpm) => update({ songTempoBpm: bpm })}
        />
      </SettingRow>
      {inKey === null && (
        <SettingRow label="Chords per progression">
          <div className="flex gap-1.5">
            {SONG_CHORD_COUNTS.map((count) => (
              <Chip
                key={count}
                selected={chordCount === count}
                onClick={() => update({ songChordCount: count })}
                className="px-3 py-1 text-sm"
              >
                {count}
              </Chip>
            ))}
          </div>
        </SettingRow>
      )}
      <SettingRow label="Show example">
        <Toggle
          checked={showExample}
          onChange={(v) => update({ songShowExample: v })}
          aria-label="Show example"
        />
      </SettingRow>
      {inKey !== null && (
        <p className="text-[13px] text-ink-muted">
          The key gives the chords, whatever the preset.
        </p>
      )}
    </div>
  )
}

function WriteButton({
  onClick,
  children,
}: {
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-[10px] border-2 border-muted-border px-2.5 py-1 text-sm font-semibold text-ink-soft transition-transform active:translate-y-[1px]"
    >
      {children}
    </button>
  )
}

// ± in 5 bpm steps, or type a value directly — 40 → 140 is a long way in
// clicks. Committing on blur, not per keystroke: the sanitizer clamps to
// [40, 140], which would rewrite "1" to 40 midway through typing "100".
function TempoField({
  tempo,
  onChange,
}: {
  tempo: number
  onChange: (bpm: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null && draft !== '') onChange(Number(draft))
    setDraft(null)
  }
  return (
    <div className="flex items-center gap-2">
      <StepBtn
        label="Decrease tempo"
        disabled={tempo <= MIN_SONG_TEMPO_BPM}
        onClick={() => onChange(tempo - 5)}
      >
        −
      </StepBtn>
      <input
        type="number"
        min={MIN_SONG_TEMPO_BPM}
        max={MAX_SONG_TEMPO_BPM}
        value={draft ?? tempo}
        aria-label="Tempo in beats per minute"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        className="w-16 rounded-[10px] border-2 border-muted-border bg-surface px-2 py-1 text-right text-[15px] font-semibold tabular-nums text-ink"
      />
      <span className="text-[13px] text-ink-muted">bpm</span>
      <StepBtn
        label="Increase tempo"
        disabled={tempo >= MAX_SONG_TEMPO_BPM}
        onClick={() => onChange(tempo + 5)}
      >
        +
      </StepBtn>
    </div>
  )
}

// What each pick means, said only once a hand is named: on Any there is nothing
// to know.
const CHORD_HAND_LINES: Record<Exclude<ChordHandPick, 'any'>, string> = {
  rh: 'Graded for your right hand alone. The app can’t check which one plays.',
  lh: 'Graded for your left hand alone. The app can’t check which one plays.',
  both: 'Asks each chord once per hand and grades them apart.',
}

function ChordHandRow({
  presetId,
  diatonicKey,
}: {
  presetId: string
  diatonicKey: PitchClass
}) {
  const hand = useSettings((s) => s.settings.chordHand)
  // Does the drafted preset have a chord one hand can hold?
  const asked = useMemo(
    () => resolveAppPool(presetId, diatonicKey).hands.length > 0,
    // The pool is resolved for the hand picked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [presetId, diatonicKey, hand],
  )
  return (
    <>
      <SettingRow label="Hand">
        <ChordHandChips />
      </SettingRow>
      {hand !== 'any' && (
        <p className="text-[13px] text-ink-muted">
          {asked
            ? CHORD_HAND_LINES[hand]
            : 'These chords take both hands, so neither is asked for.'}
        </p>
      )}
    </>
  )
}

function SettingRow({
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
        'mt-1 flex min-h-8 items-center justify-between gap-3 text-[15px] font-semibold',
        disabled ? 'text-ink-faint' : 'text-ink-soft',
      )}
    >
      {label}
      {children}
    </div>
  )
}

function StepBtn({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-[30px] w-[30px] items-center justify-center rounded-[10px] border-2 border-muted-border bg-transparent text-base font-extrabold leading-none text-ink-soft transition-transform active:translate-y-[1px] disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  )
}

const SMALL_SELECT_CLASS =
  'min-w-0 rounded-[10px] border-2 border-muted-border bg-surface px-2.5 py-1.5 text-[15px] font-semibold text-ink'

const SELECT_CLASS =
  'flex-1 rounded-[14px] border-2 border-card-border bg-surface px-3.5 py-2.5 text-[15px] font-semibold text-ink'
