import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import {
  ActiveTimeTracker,
  asDealt,
  atStep,
  changeLabel,
  builtInPresets,
  builtInScalePresets,
  isScaleCombo,
  isScalePreset,
  presetSide,
  type Side,
  completeRep,
  dealSong,
  streakAfter,
  createPoolResolver,
  createPrompt,
  poolChordKey,
  Dealer,
  songChordLabel,
  comboKey,
  dailyChordCount,
  dailyLegRemaining,
  dailyPool,
  dueDailyLeg,
  DEFAULT_DIATONIC_KEY,
  effectiveLength,
  InMemoryComboStats,
  isLearnSetComplete,
  MODE_POLICY,
  nextSongKey,
  rehearsedChords,
  reorderProgress,
  sessionLengthReached,
  romanNumeral,
  carryProgressAcrossEdit,
  expandPreset,
  unlockOrderOf,
  sanitizeSessionLength,
  scaleHandsOf,
  chordHandsOf,
  DEFAULT_SESSION_LENGTH,
  SessionRun,
  SongEngine,
  wrongHeldKeys,
  WrongNoteWatch,
  type AttemptPhase,
  type ChordPool,
  type ChordPrompt,
  type Pool,
  type PoolPassEntry,
  type GradeUpFlash,
  type Combo,
  type DailyPlan,
  EAR_PREVIEW_LEAD_MS,
  EAR_PREVIEW_STEP_MS,
  heardInSession,
  inNextKey,
  SONG_STEPS,
  SongFinder,
  SONGS_IN_A_KEY,
  withHeard,
  withSong,
  type FindPhase,
  type FindState,
  type SongNote,
  type SongsByEar,
  type EarSample,
  type EarSound,
  isSmoothPrompt,
  smoothChain,
  smoothFollowers,
  smoothly,
  type SmoothChain,
  type ComboStatsSource,
  type ComboGrade,
  type LifecycleState,
  type Hint,
  PromptJudge,
  type RepPace,
  type RepProgress,
  type RunProgress,
  type PracticeSettings,
  type Preset,
  type PresetProgressRecord,
  type Prompt,
  type PromptOutcome,
  type Rng,
  type SessionLength,
  type SessionMode,
  type SessionReport,
  type SessionRunContext,
  type SessionStats,
  type SongChord,
  type SongInKey,
  type SongState,
  type StatBucket,
  type HabitWords,
  type WrongNotesSource,
} from '../practice'
import {
  BUILT_IN_VOICING_LIBRARY,
  heldShape,
  keyName,
  keySignatureTonic,
  voicingLibrary,
  type OwnProgression,
  type PitchClass,
  type VoicingLibrary,
} from '../theory'
import {
  appStorage,
  PersistedBestStreak,
  PersistedComboStats,
  PersistedDailyActivity,
  PersistedPresetProgress,
  PersistedSongsByEar,
  PersistedWrongNotes,
  recordsForSide,
  type BestStreakSource,
  type DailyActivitySource,
  type PresetProgressSource,
  type SongsByEarSource,
} from '../storage'
import { allDays, goalMinutesNow } from '../../shared/appStore'
import {
  computeStreak,
  localDateKey,
  minutesOn,
  type PracticeDays,
} from '../../shared/days'
import { settingsStore } from './settingsStore'
import { libraryStore, type LibraryStoreState } from './libraryStore'

// Selected preset + diatonic key, remembered like the MIDI device — in the
// versioned schema (§8); the Phase 5 plain key migrates on first load. Since
// scales, also the side Home is switched to and each side's own preset
// (§7.1): `presetId` is the chords side's, as it always was.
export interface PresetSelection {
  side: Side
  presetId: string
  diatonicKey: PitchClass
  scalePresetId: string | null
}

export interface PresetMemory {
  load(): Partial<PresetSelection> | null
  save(selection: PresetSelection): void
}

export const persistedPresetMemory: PresetMemory = {
  load: () => {
    const { presetSelection, side, scalePresetId } = appStorage.state
    return { ...presetSelection, side, scalePresetId }
  },
  save: ({ side, presetId, diatonicKey, scalePresetId }) =>
    appStorage.update((state) => ({
      ...state,
      presetSelection: { presetId, diatonicKey },
      side,
      scalePresetId,
    })),
}

// Every built-in preset of both kinds (§4); each side sees its own.
export const allBuiltInPresets = (diatonicKey: PitchClass): Preset[] => [
  ...builtInPresets(diatonicKey),
  ...builtInScalePresets(),
]

function sanitizeDiatonicKey(value: unknown): PitchClass {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 11
    ? value
    : DEFAULT_DIATONIC_KEY
}

// A §5/§7 upcoming-preview entry: the next combos to be dealt, in order.
// The voicing or shape is drawn under the name (§7.3); null where the
// label omits it.
export interface UpcomingChord {
  key: string
  name: string
  variant: string | null
}

// One chip of the §6.5 Song-mode progression display: compact chord label
// ("Am") over its Roman numeral ("vi" — empty for random chords with no key),
// keyed like the per-combo stats.
export interface SongChordChip {
  key: string
  label: string
  roman: string
}

// A §6.5 phrase-summary entry, mirrored ready for display: the summary
// outlives the progression it tallies, so its labels are resolved here.
export interface SongSummaryEntry {
  label: string
  hits: number
  loops: number
}

// Ear's Ready? panel (§7.3): the session's sounds, and the one playing now.
export interface EarPreview {
  samples: readonly EarSample[]
  playing: number | null
}

// Today's progress toward the §7 daily goal, mirrored into reactive state
// whenever buffered active time flushes (appStorage itself isn't reactive).
export interface GoalProgress {
  todayMinutes: number
  streak: number
}

// The active preset's §5 unlock progress, mirrored for the top-bar chip.
export interface UnlockProgress {
  unlocked: number
  passed: number
  total: number
  // Unlocked chords the player has set aside (§5.2). Part of the snapshot so
  // a set-aside — which moves neither of the counts above — still changes
  // this object, and Home's In play row re-derives from it.
  setAside: number
  // Passes still needed before the next item opens (§5.1); 0 once all are
  // open.
  toNextUnlock: number
}

// One chord of the learn loop's set (§5.4) as the Stage and sheet read it: its
// session grade — from the loop's own reps, never the lifetime record — and
// whether that grade has reached the pass bar.
export interface LearnChordProgress {
  key: string
  label: string
  grade: ComboGrade | null
  rehearsed: boolean
}

// The learn loop's live state (§5.4). `filler` is the passed chords dealt
// alongside the set to keep the pool at three; they are named so the sheet and
// Stage can say what is being dealt, and they are deliberately absent from
// `chords` — nothing about them ends the session.
export interface LearnProgress {
  chords: readonly LearnChordProgress[]
  filler: readonly string[]
  rehearsed: number
  total: number
}

export const EMPTY_LEARN_PROGRESS: LearnProgress = {
  chords: [],
  filler: [],
  rehearsed: 0,
  total: 0,
}

const LOOKING: readonly FindPhase[] = ['listening', 'finding', 'missed']

// The keys shown for a chord being found by ear (§6.7): its bass, once that was
// told or found, or all of it.
function answerHint(find: FindState): Hint | null {
  const { song, at, shown, bassKnown, phase } = find
  const chord = song.chords[at]
  const looking = LOOKING.includes(phase)
  if (chord === undefined || !looking || !bassKnown) return null
  return { kind: 'reveal', notes: shown ? [...chord.notes] : [chord.bass] }
}

// How long the top-bar chip celebrates a fresh unlock before settling.
export const JUST_UNLOCKED_FLASH_MS = 2_500

// Buffered active time is persisted once this much accrues — every held-note
// change would rewrite the whole state blob for single-digit ms gains.
export const ACTIVE_FLUSH_MS = 5_000

// Thin adapter over the pure practice engine: picks weighted prompts from
// the selected preset, feeds held-set changes into the §6.2/§6.6 machines, mirrors
// machine state out for the UI, and records prompt outcomes into the
// persisted stats (§7: miss = any miss before the eventual
// correct). It also owns the §7.2 session layer: Learn/Practice/Song modes,
// the prompt-count length with its end-of-session Report (§7.4),
// worst-chords-only drilling, and active-minutes → daily goal/streak tracking.
export interface PracticeStoreState {
  // The side Home is switched to (§7.1). Everything below that names a
  // preset, a pool or a record is that side's.
  side: Side
  // The switched-to side's presets only — the pickers never offer the other
  // kind (§7.2).
  presets: readonly Preset[]
  presetId: string
  diatonicKey: PitchClass
  prompt: Prompt | null
  // Did the rep the ✔ flash is showing lift a chord that was still being
  // passed (§5.1: unlocked, not yet passed) to a passing grade? Set on the
  // judgment edge, where the rep is recorded and the pass applied (§6.2).
  justPassed: boolean
  // The ✔ pill's speed report for that rep (§7.3); null until a rep lands.
  pace: RepPace | null
  // The §7.3 ready gate: a Practice session (fresh or resumed) holds its first
  // prompt until the player says they're set — a tap on the Stage or any note.
  // Nothing is dealt while this is true, so time-to-correct can't absorb the
  // walk-up to the keyboard. Learn and Song don't gate (see start()).
  awaitingReady: boolean
  phase: AttemptPhase
  // Prompt shown → correct match (§7); displayed with the ✔ flash.
  reactionMs: number | null
  missCount: number
  hint: Hint | null
  // Said under the ✕ when this miss is one that keeps coming back (§6.4), and
  // the ones to keep in mind while the ready gate is up (§7.3).
  wrongAgain: string | null
  watchFor: readonly HabitWords[]
  // The hidden chord to play now (§6.7), a new object each time it sounds;
  // null cuts it off.
  earSound: EarSound | null
  // Songs by ear (§6.7): the finder's live snapshot, null outside a session of
  // them, what it plays (a new list each time, null for silence), the saved
  // record they are dealt by, and the step the last song opened, until the next
  // one starts.
  find: FindState | null
  findSound: readonly SongNote[] | null
  songsByEar: SongsByEar
  stepOpened: string | null
  // The sounds played while Ear's ready gate is up (§7.3); null otherwise.
  earPreview: EarPreview | null
  // A scale run's progress (§6.6); null for chords and block scales.
  run: RunProgress | null
  mode: SessionMode
  // Song mode (§6.5): the engine's live snapshot (null outside Song), the
  // progression display chips derived per progression, and the previous
  // phrase's summary (non-null only during a post-phrase count-in).
  song: SongState | null
  songChords: readonly SongChordChip[]
  songSummary: readonly SongSummaryEntry[] | null
  // Free-practice setting (§7): it lives beside the mode picker, not in
  // the settings panel, and resets with the app load.
  worstOnly: boolean
  // The learn loop's chord set (§5.4), same lifecycle as worstOnly: the
  // poolChordKeys the player picked in the sheet, in unlock order. Defaults to
  // the in-play chords not yet passed and is re-derived whenever the pool moves
  // under it. Learn deals these plus enough passed chords to make three.
  learnSelection: readonly string[]
  // Live state of that set (§5.4) — which of its chords have reached D on this
  // session's own reps, which is both the Stage's counter and what ends the
  // session. Empty outside Learn.
  learnProgress: LearnProgress
  // Did the rep the ✔ flash is showing just bring a selected chord up to the
  // pass bar (§5.4)? Learn's counterpart to justPassed.
  justRehearsed: boolean
  // Session length (§7.2): prompts or active minutes, ∞ for unlimited.
  // Session-only (not persisted). Applies to free practice, Ear and Smooth; Song
  // ignores it and daily practice runs to its persisted cap instead (§5.3).
  sessionLength: SessionLength
  // Reps this session has completed — counted on the ✔, Learn's included — the
  // Stage's done/length readout and the report's zero-prompt guard.
  done: number
  // Active ms accrued in *this* session — what a timed length counts against
  // (§7.2) and the Stage's ⏱ readout. Mirrored out as the buffered active
  // time moves, so it advances only while actually playing.
  sessionActiveMs: number
  // A Daily leg's length (§5.3): what was left of it today when the session
  // started, fixed there — the leg's own minutes then count against it, so
  // re-reading today's total mid-session would count them twice. null for
  // the uncapped Keep-going run once today's legs are done; 0 outside Daily.
  dailyLegLimitMinutes: number | null
  // The end-of-session Report (§7.4); null while a session is live or after
  // it's dismissed. Zero-prompt sessions end with no report (§7.2).
  report: SessionReport | null
  session: SessionStats
  // Consecutive first-try correct prompts; resets on any miss and whenever
  // the session itself resets. The UI calls this a *combo* (§7.3 "🔥 10 combo"), rhythm-game
  // sense — unrelated to a Combo, the (root, typeId, voicingId) triple stats
  // are keyed by.
  firstTryStreak: number
  // Next combos to be dealt, in order (§5/§7 preview); rebuilt whenever the
  // pool changes.
  upcoming: readonly UpcomingChord[]
  goal: GoalProgress
  // The active preset's §5 unlock state, plus a transient celebration flag
  // set for JUST_UNLOCKED_FLASH_MS when an unlock lands — with the newly
  // opened chords' labels for the unlock toast.
  progress: UnlockProgress
  justUnlocked: boolean
  justUnlockedLabels: readonly string[]
  // A combo that just climbed a grade (§7.3), shown under the ✔ pill for as
  // long as that flash lasts — like justPassed, it is news about the rep on
  // screen. Practice-only, and gated on enough attempts to mean something
  // (§5 chord score over the recent window).
  gradeUp: GradeUpFlash | null
  start(): void
  // Answer the §7.3 ready gate: deal the prompt start() withheld. A no-op
  // unless a gated session is actually waiting.
  ready(): void
  onHeldChange(held: ReadonlySet<number>): void
  // Switch Home's side (§7.1): picks up that side's remembered preset.
  // Home-only — a no-op while a session is live, which runs on one side.
  setSide(side: Side): void
  setPreset(id: string): void
  setDiatonicKey(key: PitchClass): void
  setMode(mode: SessionMode): void
  setWorstOnly(on: boolean): void
  // Set the learn loop's chords (§5.4). Sanitized against what is actually in
  // play, so a stale key from the sheet's draft can never reach generation.
  setLearnSelection(chordKeys: readonly string[]): void
  setSessionLength(length: SessionLength): void
  // The step songs by ear are dealt from (§6.7), by hand.
  setSongStep(step: number): void
  // End the session now (§7.2 End button, or auto at the length): build the
  // Report and freeze practice. A zero-prompt session ends with report = null
  // (the caller returns Home).
  endSession(): void
  // Abandon an in-flight session with no Report (§7.2 Start / Go again), so
  // the next start() begins fresh instead of resuming.
  discardSession(): void
  dismissReport(): void
  // Leaving the Stage temporarily — the MIDI gate raised by an unplug (§6.1),
  // or the session sheet opened over it (§7.2). Judging halts and the prompt
  // drops, but the session stays live: start() resumes it on return.
  pause(): void
  // A tap in Theory (§6.12), which is practice without a key played.
  countActivity(): void
  // Re-derive goal/streak state (e.g. after the goal setting changes), with
  // the minutes played so far saved first.
  refreshGoal(): void
  // Re-resolve presets/rules after the custom library changes (Phase 9):
  // a deleted active preset falls back, an edited one re-expands.
  refreshLibrary(): void
  // Another window of the app saved something (DESIGN.md §4): take over its
  // unlock progress and minutes. A live prompt stays up.
  adoptSaved(): void
  // Wipe a preset's §5 unlock progress back to the initial unlock count.
  resetPresetProgress(presetId: string): void
  // Re-derive the active preset's unlock order after the §5.1 order setting
  // changes; the unlocked count carries over onto the new order.
  refreshUnlockOrder(): void
  // Re-settle the active preset's unlocks after the §5.1 learning-window
  // setting changes: raising it opens items at once, lowering it closes none.
  refreshLearningWindow(): void
  // Re-expand a side's pool after its hand setting changes (§3.3, §3.6): which
  // hands are dealt, graded and passed on moves with it.
  refreshHand(of: Side): void
  // Every pool chord in unlock order with its locked/unlocked/passed status
  // and display label — the unlock chip's per-chord drill-down (§7).
  chordPassStatus(): readonly PoolPassEntry[]
  // The active preset's pool, and saving the progress *Show what I know* (§5.5,
  // knownStore) or the Presets page (§7.7) moved a preset to: the active one's
  // unless another is named.
  activePool(): Pool
  saveProgress(record: PresetProgressRecord, presetId?: string): void
  // §5.2 by-hand pool control on the active preset, from the Report. Both no-op when the
  // move isn't available (the MIN_ACTIVE_CHORDS floor, an already-open chord),
  // so the caller can offer them without re-deriving the rules.
  setChordAside(chordKey: string): void
  openChordForPlay(chordKey: string): void
  // How many chords daily practice (§5.3) would draw from right now — the
  // passed chords of every preset, deduplicated. Zero means the mode has
  // nothing to drill and Home / the sheet offer it disabled. Computed on
  // demand from the persisted records, so it never goes stale between
  // sessions. Unlike the pool questions, this one spans every preset, so it
  // stays here rather than on any single Pool.
  passedChordCount(): number
  // The same count for both sides at once — what sizes the two Daily legs
  // (§5.3), which Home shows together whichever side is switched to.
  passedCounts(): Record<Side, number>
  // Everything the two Daily legs are sized from right now (§5.3): the cap
  // and split, both sides' passed counts and today's Daily minutes.
  dailyPlan(): DailyPlan
  // Ready the next Daily session (§5.3) — switch to its side and to Daily —
  // for the caller to start: the due leg, capped at what is left of it, or
  // once both legs are done today the uncapped Keep-going run, on the current
  // side (the other when this one has nothing passed). Remembers the side
  // Home was on, for returnFromDaily. false with nothing passed anywhere.
  prepareDaily(): boolean
  // Put Home back on the side it was on before Daily switched it (§7.1).
  returnFromDaily(): void
}

export interface PracticeStoreDeps {
  presets?: (diatonicKey: PitchClass) => readonly Preset[]
  voicings?: () => VoicingLibrary
  stats?: ComboStatsSource
  activity?: DailyActivitySource
  progress?: PresetProgressSource
  bestStreak?: BestStreakSource
  songsByEar?: SongsByEarSource
  wrongNotes?: WrongNotesSource
  memory?: PresetMemory
  rng?: Rng
  now?: () => number
  settings?: () => PracticeSettings
  ownProgressions?: () => readonly OwnProgression[]
  // Saves the key a real progression has moved on to (§6.5).
  saveSongKey?: (songKey: PitchClass) => void
  // The goal and the days it is measured on are the whole app's: minutes on
  // the melodies side count here too (DESIGN.md §3).
  goalMinutes?: () => number
  days?: () => PracticeDays
}

export function createPracticeStore({
  presets = allBuiltInPresets,
  voicings = () => BUILT_IN_VOICING_LIBRARY,
  stats = new PersistedComboStats(appStorage),
  activity = new PersistedDailyActivity(appStorage),
  progress: progressStore = new PersistedPresetProgress(appStorage),
  bestStreak = new PersistedBestStreak(appStorage),
  songsByEar = new PersistedSongsByEar(appStorage),
  wrongNotes = new PersistedWrongNotes(appStorage),
  memory = persistedPresetMemory,
  rng = Math.random,
  now = Date.now,
  settings = () => settingsStore.getState().settings,
  ownProgressions = () => libraryStore.getState().customProgressions,
  saveSongKey = (songKey) => settingsStore.getState().update({ songKey }),
  goalMinutes = goalMinutesNow,
  days = () => activity.records(),
}: PracticeStoreDeps = {}) {
  // What gets dealt next (§5): the upcoming preview, the no-repeat history it
  // is drawn against and the chords a mid-session unlock holds back (§5.1).
  // Told what happened rather than reset by hand; replaced wholesale at each
  // session start, which is what makes last session's unlocks this one's pool.
  const newDealer = () =>
    new Dealer({
      stats,
      rng,
      holdNewUnlocks: () => settings().holdNewUnlocks,
    })
  let dealer = newDealer()
  let currentCombo: Combo | null = null
  // What this session has accumulated about itself (§7.2) — its recorded
  // prompts, the chords it passed / opened / rehearsed, its active time and the
  // grade climbs already announced. Replaced wholesale at each session start,
  // which is what makes a session start over.
  let run = new SessionRun()
  // Which wrong notes it is making, and which of those are habits (§6.4).
  let wrongWatch = new WrongNoteWatch(wrongNotes)
  // Is a session running (§7.2)? True from start() until the session ends —
  // through a Report (endSession/the length) or a restart (discardSession) —
  // and it stays true across a pause(), which is what lets the Stage resume
  // instead of restarting. Nothing generates a prompt while this is false, so
  // Home's mode chips and the session sheet's pickers are pure config: no
  // judging, no stats, no Song clock outside the Stage (§7.1).
  let sessionLive = false
  // Is that session paused (§7.2) — the sheet open over it, or the no-keyboard
  // screen up? Nothing is dealt until start() resumes it, neither by a note
  // answering the ready gate behind the sheet nor by a setting changed in it.
  let paused = false
  // The learn loop's own stat source (§5.4): grading is session-local, so the
  // loop reads and writes this and never the persisted records — it can't move
  // a lifetime grade, the weighting or the unlock queue. Replaced wholesale at
  // each session start, which is what makes a chord's progress start over.
  let learnStats = new InMemoryComboStats()
  // Which selected chords have reached the pass bar on those reps, and their
  // labels in the order they got there — the Stage counter and the Report list.
  let learnRehearsed: ReadonlySet<string> = new Set()
  // Where the hand is in Smooth (§6.10): the shape just played, which the next
  // chord starts from. Null until the first chord is down, and again after a
  // break, when the hand has left it.
  let chain: SmoothChain | null = null
  // Was the first miss of the change on screen the right chord farther off?
  let wentFarther = false
  // The keys down, for reading the shape that was just judged right.
  let heldNow: ReadonlySet<number> = new Set()
  // Buffered active time, deliberately *not* session-scoped: a partial flush
  // survives into the next session, so it outlives the run beside it (§7.6).
  let pendingActiveMs = 0
  const activeTime = new ActiveTimeTracker()

  const remembered = memory.load()
  const initialKey = sanitizeDiatonicKey(remembered?.diatonicKey)
  const sidePresets = (side: Side, key: PitchClass): readonly Preset[] =>
    presets(key).filter((preset) => presetSide(preset) === side)
  // A remembered id stands only if its side still offers it.
  const pickId = (side: Side, id: string | null | undefined): string | null => {
    const list = sidePresets(side, initialKey)
    return list.find((p) => p.id === id)?.id ?? list[0]?.id ?? null
  }
  // Each side's active preset (§7.1), remembered across switches.
  const chosen: Record<Side, string | null> = {
    chords: pickId('chords', remembered?.presetId),
    scales: pickId('scales', remembered?.scalePresetId),
  }
  // The remembered side, unless it has nothing to offer.
  const preferredSide: Side =
    remembered?.side === 'scales' ? 'scales' : 'chords'
  let side: Side =
    chosen[preferredSide] !== null
      ? preferredSide
      : preferredSide === 'chords'
        ? 'scales'
        : 'chords'
  const initialId = chosen[side]
  if (initialId === null) throw new Error('No presets defined')
  const initialPresets = sidePresets(side, initialKey)

  const currentGoal = (): GoalProgress => {
    const all = days()
    const todayKey = localDateKey(new Date(now()))
    return {
      todayMinutes: minutesOn(all, todayKey),
      streak: computeStreak(all, goalMinutes(), todayKey),
    }
  }

  return createStore<PracticeStoreState>()((set, get) => {
    // One resolver per side, so a vanished preset falls back to one of its
    // own kind rather than across the switch.
    const resolverFor = (of: Side) =>
      createPoolResolver({
        presets: (key) => sidePresets(of, key),
        voicings,
        storedProgress: (id: string) => progressStore.get(id),
        unlockByFifths: () => settings().unlockByFifths,
        learningAtOnce: () => settings().learningAtOnce,
        stats,
        scaleHands: () => scaleHandsOf(settings().scaleHand),
        chordHands: () => chordHandsOf(settings().chordHand),
      })
    const resolvers: Record<Side, ReturnType<typeof resolverFor>> = {
      chords: resolverFor('chords'),
      scales: resolverFor('scales'),
    }
    const resolvePool = (presetId: string, key: PitchClass) =>
      resolvers[side](presetId, key)

    const saveSelection = (diatonicKey: PitchClass) =>
      memory.save({
        side,
        presetId: chosen.chords ?? '',
        diatonicKey,
        scalePresetId: chosen.scales,
      })

    // The pool the session draws from (§4/§5): the resolved preset with its
    // expansion, chord order and §5.1 progress record. Immutable — every path
    // that moves the progress or the library assigns a new one, so nothing
    // derived from it can be left behind.
    let pool = resolvePool(initialId, initialKey)
    // The unlock order the saved progress is in, to carry it when it changes.
    let ordersByFifths = settings().unlockByFifths

    let justUnlockedTimer: ReturnType<typeof setTimeout> | null = null

    // Persist a reconciliation that changed a stored record, so the self-heal
    // happens once instead of on every load. Only for the pool actually
    // switched to — resolving a draft (§7.2) never writes.
    const persistReconciliation = () => {
      if (pool.reconciled) progressStore.set(pool.presetId, pool.progressRecord)
    }
    persistReconciliation()

    // The §5.3 daily pool: every preset's passed chords, folded together —
    // per side, since the scale leg drills scale presets and the chord leg
    // chord presets.
    // Cached because it resolves *every* preset (built-ins plus custom) and is
    // asked for on each prompt — both sides, since the leg's length depends on
    // what the other side has passed; `invalidateDaily` marks them stale,
    // which every path that can change a preset's pool or its progress does.
    // The side Home was on before a Daily run switched it (§7.1), restored on
    // the way back Home; null outside a run.
    let dailyReturnSide: Side | null = null
    // Whether the Daily session being readied is the uncapped Keep-going run
    // (§5.3) rather than a leg — decided by prepareDaily, read at the start.
    let dailyKeepGoing = false

    let dailyCombos: Record<Side, Combo[] | null> = {
      chords: null,
      scales: null,
    }
    const invalidateDaily = () => {
      dailyCombos = { chords: null, scales: null }
    }

    const buildDailyPool = (forSide: Side): Combo[] => {
      const key = get().diatonicKey
      return dailyPool(
        sidePresets(forSide, key).map((preset) => {
          // That side's resolver, not resolvePool's current-side one: Home
          // sizes both legs whichever side is switched to.
          const p = resolvers[forSide](preset.id, key)
          return {
            combos: p.combos,
            chordOrder: p.chordOrder,
            record: p.progressRecord,
          }
        }),
      )
    }

    const dailyPoolOf = (forSide: Side): Combo[] =>
      (dailyCombos[forSide] ??= buildDailyPool(forSide))
    const currentDailyPool = (): Combo[] => dailyPoolOf(side)

    const clearUnlockFlash = () => {
      if (justUnlockedTimer !== null) {
        clearTimeout(justUnlockedTimer)
        justUnlockedTimer = null
      }
    }

    const flashJustUnlocked = (labels: readonly string[]) => {
      clearUnlockFlash()
      set({ justUnlocked: true, justUnlockedLabels: labels })
      justUnlockedTimer = setTimeout(() => {
        justUnlockedTimer = null
        set({ justUnlocked: false, justUnlockedLabels: [] })
      }, JUST_UNLOCKED_FLASH_MS)
    }

    // The grade-up notice has no timer of its own — it rides the ✔ flash
    // (§7.3, judgeGradeUp), so it only needs clearing when practice stops.
    const clearGradeFlash = () => {
      if (get().gradeUp !== null) set({ gradeUp: null })
    }

    // A selected chord's grade on this session's reps alone (§5.4) — the same
    // fold and the same pass bar as the pool's own grade, over different
    // evidence.
    const learnChordGrade = (chordKey: string): ComboGrade | null =>
      pool.chordGrade(chordKey, learnStats)

    // Re-derive which selected chords are rehearsed and publish the loop's
    // state (§5.4). Called after each learn rep and wherever the selection or
    // the pool moves, so `learnProgress` is never read against a stale set.
    const publishLearnProgress = () => {
      const selection = get().learnSelection
      if (!MODE_POLICY[get().mode].hasLearnLoop) {
        if (get().learnProgress !== EMPTY_LEARN_PROGRESS) {
          set({ learnProgress: EMPTY_LEARN_PROGRESS })
        }
        return
      }
      learnRehearsed = rehearsedChords(selection, learnChordGrade)
      const chords = selection.map((key) => ({
        key,
        label: pool.label(key),
        grade: learnChordGrade(key),
        rehearsed: learnRehearsed.has(key),
      }))
      for (const chord of chords) {
        if (chord.rehearsed) run.noteRehearsed(chord.label)
      }
      set({
        learnProgress: {
          chords,
          filler: pool.fillerLabels(selection),
          rehearsed: learnRehearsed.size,
          total: selection.length,
        },
      })
    }

    // Keep the selection valid against the pool it names (§5.4): a preset or key
    // change, a library edit, a set-aside, a progress reset. Anything no longer
    // in play drops out, and a selection emptied that way falls back to the
    // default rather than leaving the loop with nothing to finish.
    const syncLearnSelection = () => {
      const sanitized = pool.sanitizeLearnSet(get().learnSelection)
      const selection =
        sanitized.length > 0 ? sanitized : pool.defaultLearnSet()
      set({ learnSelection: selection })
      publishLearnProgress()
    }

    // The unlock record moved — a pass, an unlock, a by-hand open or set-aside.
    // Which chords are waiting to be passed moved with it, so the set reopens
    // on the default (§5.4): a chord that just unlocked joins it, one that just
    // passed leaves it. Learn never passes anything, so this can't pull the set
    // out from under a live loop.
    const resetLearnSelection = () => {
      set({ learnSelection: pool.defaultLearnSet() })
      publishLearnProgress()
    }

    // Writes a by-hand progress move (§5.2) through: persist, swap in the
    // moved pool, tell the dealer what is dealable changed and redeal a live
    // prompt so a chord just set aside isn't left on screen. These are
    // Home/Report controls, so a live prompt is the paused-with-settings-open
    // case rather than the usual one.
    const applyManualProgress = (next: Pool) => {
      if (next === pool) return
      pool = next
      progressStore.set(pool.presetId, pool.progressRecord)
      dealer.narrowed()
      invalidateDaily() // a benched chord leaves the daily pool too (§5.3)
      set({ progress: pool.progress })
      resetLearnSelection()
      if (get().mode !== 'song' && get().prompt !== null) nextPrompt()
    }

    // Writes a rep's pass through to the §5 unlock progress (completeRep only
    // returns one in free practice — daily draws from every preset at once and
    // has nothing left to pass, §5.3). An unlock goes to the dealer, which
    // holds the new chords for the next session or lets them straight in
    // (holdNewUnlocks, §5.1).
    const applyRepProgress = ({ pool: next, passed, opened }: RepProgress) => {
      // Collected for the Report (§7.4).
      const asked = currentCombo
      run.notePassed(
        pool.label(
          passed,
          asked !== null && !isScaleCombo(asked) ? asked.rootName : undefined,
        ),
      )
      pool = next
      progressStore.set(pool.presetId, pool.progressRecord)
      invalidateDaily() // a chord just passed — it joins the daily pool (§5.3)
      set({ progress: pool.progress })
      resetLearnSelection()
      if (opened.length > 0) {
        dealer.unlocked(opened)
        const newLabels = opened.map((key) => pool.label(key))
        run.noteUnlocked(newLabels)
        flashJustUnlocked(newLabels)
      }
    }

    // Learn and free practice generate only from the selected preset's
    // unlocked chords (§5); Song bypasses this entirely (it draws from the
    // preset's raw pool) and daily practice replaces it with the cross-preset
    // passed pool (§5.3). "Worst chords only" (free, §5/§7) and the learn
    // loop's chord set (§5.4) then each narrow generation within the unlocked
    // set. The dealer takes the first of these with anything dealable left
    // once held unlocks are out (§5.1), so an empty narrowing (every unlocked
    // chord already passed with nothing ever missed, a selection the pool no
    // longer contains) falls back to the whole unlocked pool.
    const candidates = (): (readonly Combo[])[] => {
      const state = get()
      if (state.mode === 'daily') {
        // The mode is offered only when something is passed
        // (passedChordCount); the in-play pool behind it is defensive.
        return [currentDailyPool(), pool.inPlay]
      }
      // Offered only when they have something to deal; what is in play stands
      // behind it, as for daily.
      if (MODE_POLICY[state.mode].byEar) return [pool.ear.combos, pool.inPlay]
      if (MODE_POLICY[state.mode].smooth) {
        return [pool.smooth.combos, pool.inPlay]
      }
      const narrowings: (readonly Combo[])[] = []
      if (MODE_POLICY[state.mode].supportsWorstOnly && state.worstOnly) {
        narrowings.push(pool.worstOnly())
      }
      if (state.mode === 'learn') {
        narrowings.push(pool.learnSet(state.learnSelection))
      }
      return [...narrowings, pool.inPlay]
    }

    // The pool this mode's chords are named through.
    const namingPool = () => (get().mode === 'daily' ? pool.withoutKey() : pool)

    const spellRootHere = (root: PitchClass) => namingPool().rootSpelling(root)

    // Wrong notes are read where a chord or scale is asked by name and recalled
    // (§6.4): Learn shows the answer, Song is on the clock, both kinds of Ear have
    // mix-ups, and Smooth asks for the nearest shape of a chord already known.
    const tellsWrongNotes = () => {
      const { graded, byEar, smooth } = MODE_POLICY[get().mode]
      return graded && !byEar && !smooth
    }

    const nextPrompt = () => {
      if (get().mode === 'songsByEar') {
        finder.start()
        return
      }
      const { byEar, smooth } = MODE_POLICY[get().mode]
      const naming = namingPool()
      const { combo, upcoming } = dealer.deal(
        candidates(),
        byEar,
        (c) => (settings().randomRootNames ? naming.randomlyNamed(c, rng) : c),
        smooth
          ? (from, ahead) =>
              smoothFollowers(
                from,
                ahead,
                chain,
                run.events.map(({ key }) => key),
              )
          : undefined,
      )
      currentCombo = combo
      const dealt = naming.promptFor(combo)
      const prompt =
        smooth && dealt.kind === 'chord' ? smoothly(dealt, chain) : dealt
      wrongWatch.promptShown()
      set({
        prompt,
        wrongAgain: null,
        justPassed: false,
        pace: null,
        // By ear, naming what is coming would answer it (§6.7).
        upcoming: byEar
          ? []
          : upcoming.map((c) => ({
              key: comboKey(c),
              ...naming.comboLabelParts(c),
            })),
      })
      machine.promptShown(prompt)
    }

    // Ear's ready gate plays the session's sounds once (§7.3), until it is
    // answered or the Stage is left.
    let previewTimer: ReturnType<typeof setTimeout> | null = null
    const stopPreview = () => {
      if (previewTimer !== null) clearTimeout(previewTimer)
      previewTimer = null
      if (get().earPreview !== null) set({ earPreview: null, earSound: null })
    }

    const startPreview = () => {
      const samples = pool.earSamples
      if (samples.length === 0) return
      const play = (index: number) => {
        const sample = samples[index]
        if (sample === undefined) {
          previewTimer = null
          set({ earPreview: { samples, playing: null } })
          return
        }
        set({
          earPreview: { samples, playing: index },
          earSound: { notes: sample.notes, bassFirst: false },
        })
        previewTimer = setTimeout(() => play(index + 1), EAR_PREVIEW_STEP_MS)
      }
      set({ earPreview: { samples, playing: null } })
      previewTimer = setTimeout(() => play(0), EAR_PREVIEW_LEAD_MS)
    }

    // Deal the next prompt, or raise the §7.3 ready gate instead when a
    // practice session has nothing on screen yet: entering the Stage, and
    // every pool change that lands while the gate is still up (a preset
    // switch, a sheet toggle over a paused session). A prompt already showing
    // means the player is at the keyboard, so a pool change re-deals at once
    // as it always has — the gate is about the *first* prompt's clock.
    // Paused, neither happens: start() comes back through here.
    const dealOrGate = () => {
      if (paused) return
      stopPreview()
      if (MODE_POLICY[get().mode].gatesOnReady && get().prompt === null) {
        set({
          awaitingReady: true,
          watchFor: tellsWrongNotes()
            ? wrongWatch.watchFor(
                new Set(
                  (candidates().find((c) => c.length > 0) ?? []).map(
                    poolChordKey,
                  ),
                ),
                spellRootHere,
              )
            : [],
        })
        if (MODE_POLICY[get().mode].byEar) startPreview()
        return
      }
      set({ awaitingReady: false })
      nextPrompt()
    }

    // What actually ends this session (§7.2), resolved per mode by the policy
    // — the same rule the Stage's progress readout reads.
    const currentLength = (): SessionLength =>
      effectiveLength(
        get().mode,
        get().sessionLength,
        get().dailyLegLimitMinutes,
      )

    // The rep on screen reached its ✔ (§6.2): record it now, while the flash
    // is up, so everything the pill says is read back from what was written.
    // completeRep writes the combo record — the persisted one, or the learn
    // loop's own (§5.4) — and the rest lands here: the pass and any unlock,
    // the Report log and session tallies, the loop's progress and the flashes.
    // Everything that interrupts the advance window afterwards (a preset
    // switch, End, a pause) finds the rep already counted.
    const recordRep = (next: LifecycleState) => {
      if (currentCombo === null) return
      const { prompt } = get()
      const change = prompt !== null && isSmoothPrompt(prompt) ? prompt : null
      if (change !== null) {
        const shape = heldShape(heldNow, change.chord)
        if (shape !== null) {
          chain = smoothChain(
            chain,
            comboKey(currentCombo),
            change.displayName,
            shape,
            change.smooth.shapes,
          )
        }
        // The chord that starts a chain is no change yet (§6.10).
        if (change.smooth.from === null) return
        if (next.missCount > 0 && wentFarther) run.noteFarther()
      }
      const result = completeRep(next, currentCombo, {
        mode: get().mode,
        pool: namingPool(),
        stats,
        learnStats,
        learnSelection: get().learnSelection,
        learnRehearsed,
      })
      if (result.progress !== null) applyRepProgress(result.progress)
      if (result.event !== null) {
        const from = change?.smooth.from?.key
        run.logEvent(
          change === null || from === undefined
            ? result.event
            : { ...result.event, label: changeLabel(change), from },
        )
      }
      if (tellsWrongNotes()) {
        wrongWatch.repDone(poolChordKey(currentCombo), next.missCount === 0)
      }
      publishLearnProgress()
      // A climb comes back as a candidate: whether it is *worth* saying is
      // about the rep, whether it has already been said is about the session
      // (§7.3), and the run answers that. The pill only ever shows the three
      // fields, so that is what is published.
      const { climb } = result
      const gradeUp: GradeUpFlash | null =
        climb !== null && run.announceGradeUp(climb.key, climb.to)
          ? { label: climb.label, from: climb.from, to: climb.to }
          : null
      set((state) => ({
        session: run.stats(),
        done: state.done + 1,
        justPassed: result.justPassed,
        justRehearsed: result.justRehearsed,
        gradeUp,
        pace: result.pace,
      }))
    }

    // Learn is stats-neutral (§5) and Song bars have no self-paced streak, so
    // only the modes the policy says streak move the count. Both writes stay
    // here: a reset publishes a 0 that is not a best streak to record.
    const applyStreak = (next: LifecycleState) => {
      const state = get()
      if (!MODE_POLICY[state.mode].streaks) return
      const firstTryStreak = streakAfter(state, next)
      if (firstTryStreak === null) return
      set({ firstTryStreak })
      // Ten chords in a row and ten scales in a row are different feats.
      if (firstTryStreak > 0) bestStreak.record(firstTryStreak, side)
    }

    const machine = new PromptJudge({
      settings,
      now,
      // Learn mode shows the answer from the start (§7), so misses never
      // escalate to the redundant miss-3 reveal (§6.4).
      revealOnMisses: () => !MODE_POLICY[get().mode].revealsAnswer,
      onState: (state) => {
        // Both read the pre-transition state, so they run before the set()
        applyStreak(state)
        if (state.missCount === 1 && get().missCount === 0) {
          wentFarther = state.hint?.kind === 'farther'
        }
        if (state.phase === 'advancing' && get().phase !== 'advancing') {
          recordRep(state)
        }
        // A run goes on past the note it was about, the reveal still up.
        const { wrongAgain, run: runBefore } = get()
        if (
          wrongAgain !== null &&
          (state.hint === null || state.run?.played !== runBefore?.played)
        ) {
          set({ wrongAgain: null })
        }
        set(state)
      },
      onSound: (earSound) => set({ earSound }),
      onMixUp: (mixUp) =>
        run.noteMixUp(asDealt(mixUp, pool.ear.combos, voicings())),
      onWrongNotes: (wrong) => {
        const { prompt } = get()
        if (currentCombo === null || prompt === null) return
        if (!tellsWrongNotes()) return
        set({
          wrongAgain: wrongWatch.noted(
            poolChordKey(currentCombo),
            wrong,
            // Played for it, another chord goes by its own root.
            (root) =>
              root === prompt.rootSpelling.pc
                ? prompt.rootSpelling
                : spellRootHere(root),
          ),
        })
      },
      onAdvance: () => {
        // The learn loop ends on its set, not on a length (§5.4) — checked
        // here, between prompts, for the same reason the length is.
        if (
          MODE_POLICY[get().mode].hasLearnLoop &&
          isLearnSetComplete(get().learnSelection, learnRehearsed)
        ) {
          concludeSession()
          return
        }
        // Checked between prompts, so a timed session never cuts a rep off
        // mid-attempt (§7.2) — and its clock is active time, so it can only
        // run out while someone is playing.
        if (sessionLengthReached(currentLength(), get().done, run.activeMs)) {
          concludeSession() // reached the §7.2 length → Report
          return
        }
        nextPrompt()
      },
    })

    // Song mode (§6.5): the clock-paced engine beside the self-paced
    // machine — only one is live per mode. Random chords draw from the
    // active preset's pool, same as the other modes; prompts are derived per
    // progression (identity-compared: the engine replaces the array
    // wholesale) so the keyboard/staff reuse the ordinary Prompt plumbing.
    let songProgression: readonly SongChord[] = []
    let songPrompts: ChordPrompt[] = []
    let songHeld: ReadonlySet<number> = new Set()

    // Song drills chord transitions (§6.5), so the Scales side has no Song
    // mode and a scale preset never gets here.
    const songPoolOf = (p: Pool): ChordPool => {
      if (isScalePreset(p.preset)) {
        throw new Error(`Song mode needs a chord preset: ${p.preset.id}`)
      }
      return p.preset.pool
    }

    const songComboKey = (chord: SongChord): string =>
      comboKey({ root: chord.root, typeId: chord.typeId, voicingId: 'any' })

    // Chip/summary label: a real progression's chords are named by its key, a
    // random one's through the pool like every other label — the diatonic
    // pool's key spellings included.
    const songLabel = (chord: SongChord): string =>
      songChordLabel(
        chord.named?.root ?? pool.rootSpelling(chord.root),
        chord.typeId,
      )

    const songPrompt = (
      { root, typeId, named }: SongChord,
      inKey: SongInKey | null,
    ): ChordPrompt => {
      const combo = { root, typeId, voicingId: 'any' }
      if (named === undefined || inKey === null) return pool.promptFor(combo)
      return {
        ...createPrompt(combo, named.root),
        signatureTonic: keySignatureTonic(inKey.key, inKey.progression.mode),
      }
    }

    // Song's §6.4-style wrong-key marking, without the hint machinery: a
    // foreign held key is marked while held, never escalating. Recomputed on
    // every held change AND every engine emit — the mark must follow the
    // chord when the bar turns over under sustained keys.
    const songWrongHint = (state: SongState | null): Hint | null => {
      if (state === null || state.countingIn) return null
      const chord = songPrompts[state.barIndex]?.chord
      if (chord === undefined) return null
      const notes = wrongHeldKeys(songHeld, chord)
      return notes.length > 0 ? { kind: 'wrong-keys', notes } : null
    }

    const songEngine = new SongEngine({
      settings,
      ownProgressions,
      now,
      rng,
      onState: (state) => {
        if (state.progression !== songProgression) {
          songProgression = state.progression
          songPrompts = state.progression.map((chord) =>
            songPrompt(chord, state.inKey),
          )
          set({
            songChords: state.progression.map((chord) => ({
              key: songComboKey(chord),
              label: songLabel(chord),
              roman:
                chord.named?.numeral ??
                (chord.degree === null ? '' : romanNumeral(chord.degree)),
            })),
          })
        }
        set({
          song: state,
          prompt: songPrompts[state.barIndex] ?? null,
          hint: songWrongHint(state),
          songSummary:
            state.phraseSummary?.map((entry) => ({
              label: songLabel(entry.chord),
              hits: entry.hits,
              loops: entry.loops,
            })) ?? null,
        })
      },
      // Each judged bar feeds the per-combo record — hit = first-try, miss =
      // attempt — with no time sample (§6.5); Practice weighting inherits it.
      // A bar also counts as a played prompt in the session (§7.4): it logs a
      // (timeless) session event and ticks the tallies, so a Song session
      // produces a Report like any other. Song ignores the length (§7.2), so
      // there's no end check here — it runs until the End button.
      onBarResult: (chord, hit) => {
        const key = songComboKey(chord)
        const outcome: PromptOutcome = hit ? 'first-try' : 'missed'
        const inKey = get().song?.inKey ?? null
        stats.record(key, outcome, null)
        run.logEvent({
          key,
          label: songLabel(chord),
          outcome,
          timeToCorrectMs: null,
          ...(inKey !== null && {
            inKey: {
              progression: inKey.progression.name,
              key: keyName(inKey.key, inKey.progression.mode),
            },
          }),
        })
        set((state) => ({ session: run.stats(), done: state.done + 1 }))
      },
      onPhraseEnd: (inKey) => {
        if (inKey !== null && settings().songKeyMoves) {
          saveSongKey(nextSongKey(inKey.key))
        }
      },
    })

    // Leaving Song: halt the clock (the in-flight bar is abandoned silently)
    // and drop the derived state.
    const leaveSong = () => {
      songEngine.stop()
      songProgression = []
      songPrompts = []
      set({ song: null, songChords: [], songSummary: null, hint: null })
    }

    // Songs by ear (§6.7): a third engine, which deals its own songs from its own
    // record. What was dealt lately, and how many in this key, are the
    // session's.
    let songsDealt: string[] = []

    const saveSongs = (record: SongsByEar) => {
      songsByEar.save(record)
      set({ songsByEar: record })
    }

    const finder = new SongFinder({
      settings,
      nextSong: () => {
        const song = dealSong(songsByEar.record, songsDealt, rng)
        songsDealt = [...songsDealt, song.text]
        set({ stepOpened: null })
        return song
      },
      onState: (find) =>
        set({ find, hint: find === null ? null : answerHint(find) }),
      onSound: (findSound) => set({ findSound }),
      onChord: ({ numeral }, outcome) => {
        saveSongs(withHeard(songsByEar.record, numeral, outcome))
        songsByEar.countChord(outcome)
        run.logEvent({
          key: numeral,
          label: numeral,
          outcome,
          timeToCorrectMs: null,
        })
        set((state) => ({ session: run.stats(), done: state.done + 1 }))
      },
      onMixUp: (mixUp) => run.noteNumeralMixUp(mixUp),
      onSongFound: (missed) => {
        const before = songsByEar.record
        const after = withSong(before, missed)
        const opened =
          after.step > before.step
            ? (SONG_STEPS[after.step]?.adds ?? null)
            : null
        run.noteSongFound(opened)
        saveSongs(
          songsDealt.length % SONGS_IN_A_KEY === 0 ? inNextKey(after) : after,
        )
        set({ stepOpened: opened })
      },
      onSongOver: () => {
        // Checked between songs, so none is cut off (§7.2).
        if (!sessionLengthReached(currentLength(), get().done, run.activeMs)) {
          return true
        }
        concludeSession()
        return false
      },
    })

    // Active minutes (§7): every held-note change is an interaction event
    // for the ActiveTimeTracker rule — including Learn mode and free play,
    // which count toward the goal even though they record no stats (§5).
    const publishGoal = () => set({ goal: currentGoal() })

    const flushActivity = () => {
      if (pendingActiveMs > 0) {
        // A Daily leg's minutes are its side's resume point too (§5.3) — the
        // session's only: the mode stays Daily after it, on the Report and Home.
        activity.addMinutes(
          pendingActiveMs / 60_000,
          sessionLive && !paused && get().mode === 'daily' ? side : undefined,
        )
        pendingActiveMs = 0
      }
      publishGoal()
    }

    const touchActivity = () => {
      const delta = activeTime.touch(now())
      if (delta === 0) return
      pendingActiveMs += delta
      // This session's share: the report's time increment, and the clock a
      // timed session (§7.2) and daily practice's cap (§5.3) run against. Not
      // chords played into the sheet over it (§6.5): those are only the day's.
      if (!paused) {
        run.addActiveMs(delta)
        set({ sessionActiveMs: run.activeMs })
      }
      if (pendingActiveMs >= ACTIVE_FLUSH_MS) flushActivity()
    }

    const resetSession = () => {
      run = new SessionRun()
      chain = null
      wrongWatch = new WrongNoteWatch(wrongNotes)
      dealer = newDealer() // last session's unlocks are this one's pool
      songsDealt = []
      // A fresh loop grades from nothing (§5.4): last session's reps are gone,
      // so a chord rehearsed yesterday must be brought up again today. That is
      // the point of grading the session rather than the record.
      learnStats = new InMemoryComboStats()
      learnRehearsed = new Set()
      set({
        session: run.stats(),
        firstTryStreak: 0,
        done: 0,
        sessionActiveMs: 0,
        dailyLegLimitMinutes:
          get().mode !== 'daily'
            ? 0
            : dailyKeepGoing
              ? null
              : dailyLegRemaining(side, get().dailyPlan()),
        awaitingReady: false,
        justRehearsed: false,
      })
      publishLearnProgress()
    }

    // Everything the §7.4 Report needs that the session itself doesn't hold:
    // the persisted history it is measured against, and the figures derived
    // from the pool it was drawn from. The run merges its own tallies in.
    const reportContext = (): SessionRunContext => {
      // Baselines and Total prompts are the session's side's, or a mode by ear's
      // or Smooth's own;
      // Total time is shared, and recordsForSide keeps active minutes whole
      // (§7.4).
      const { mode } = get()
      const { byEar, smooth } = MODE_POLICY[mode]
      const bucket: StatBucket =
        mode === 'songsByEar' ? mode : byEar ? 'ear' : smooth ? 'smooth' : side
      const records = recordsForSide(activity.records(), bucket)
      let lifetimePrompts = 0
      let lifetimeActiveMinutes = 0
      for (const record of Object.values(records)) {
        lifetimePrompts += record.prompts
        lifetimeActiveMinutes += record.activeMinutes
      }
      return {
        mode: get().mode,
        promptsPlayed: get().done,
        records,
        todayKey: localDateKey(new Date(now())),
        lifetime: {
          prompts: lifetimePrompts,
          activeMinutes: lifetimeActiveMinutes,
        },
        goal: currentGoal(),
        chords: namingPool().reportChords(run.events),
        setAside: pool.setAsideChords(),
        unlockedTotals: pool.progress,
        learnRemaining: get()
          .learnProgress.chords.filter((chord) => !chord.rehearsed)
          .map((chord) => chord.label),
        heard: heardInSession(run.events, voicings()),
        wrongNotes: wrongWatch.report(spellRootHere),
      }
    }

    // Halt practice without deciding what comes next: the Song clock and the
    // attempt machine stop, buffered active time lands, the prompt clears and
    // the session is no longer live. Shared by the two ways a session ends —
    // with a Report (concludeSession) or without one (discardSession).
    const haltSession = () => {
      if (get().mode === 'song') leaveSong()
      finder.stop()
      stopPreview()
      machine.stop()
      flushActivity()
      sessionLive = false
      paused = false
      clearGradeFlash() // the ✔ it rode is gone with the prompt
      set({
        prompt: null,
        justPassed: false,
        justRehearsed: false,
        awaitingReady: false,
      })
    }

    // End the current session (§7.2): freeze practice and show the Report — or
    // return with no report when zero prompts played. Every ✔ was recorded
    // when it landed, so nothing is pending.
    const concludeSession = () => {
      haltSession()
      set({ report: get().done > 0 ? run.report(reportContext()) : null })
    }

    const applySelection = (presetId: string, diatonicKey: PitchClass) => {
      // A ✔ still waiting out its advance timer was counted on the ✔; the
      // timer itself dies with the next promptShown().
      pool = resolvePool(presetId, diatonicKey)
      persistReconciliation()
      dealer.repooled()
      // The diatonic preset's pool follows its key, so the passed set can
      // move under a selection change as well as a progress one (§5.3).
      invalidateDaily()
      clearUnlockFlash()
      clearGradeFlash()
      chosen[side] = pool.presetId
      saveSelection(diatonicKey)
      set({
        side,
        presets: sidePresets(side, diatonicKey),
        presetId: pool.presetId,
        diatonicKey,
        progress: pool.progress,
        justUnlocked: false,
        justUnlockedLabels: [],
      })
      // The selection names chords in the *old* pool (§5.4) — re-derive it
      // before anything generates from the new one.
      syncLearnSelection()
      // Outside a session this is pure config (Home's Change control, the
      // sheet's preset picker) — the pool is picked up by the next start().
      if (!sessionLive) return
      // A live song rebuilds from the new pool with a fresh count-in; a
      // paused one (no clock) picks the pool up on the next start().
      if (get().mode === 'song') {
        songEngine.setPool(songPoolOf(pool))
        return
      }
      if (get().mode === 'songsByEar') return // its chords are the key's
      dealOrGate()
    }

    return {
      side,
      presets: initialPresets,
      presetId: initialId,
      diatonicKey: initialKey,
      prompt: null,
      justPassed: false,
      pace: null,
      awaitingReady: false,
      phase: 'idle',
      reactionMs: null,
      missCount: 0,
      hint: null,
      wrongAgain: null,
      watchFor: [],
      earSound: null,
      earPreview: null,
      find: null,
      findSound: null,
      songsByEar: songsByEar.record,
      stepOpened: null,
      run: null,
      mode: 'free',
      song: null,
      songChords: [],
      songSummary: null,
      worstOnly: false,
      learnSelection: pool.defaultLearnSet(),
      learnProgress: EMPTY_LEARN_PROGRESS,
      justRehearsed: false,
      sessionLength: DEFAULT_SESSION_LENGTH,
      done: 0,
      sessionActiveMs: 0,
      dailyLegLimitMinutes: 0,
      report: null,
      session: run.stats(),
      firstTryStreak: 0,
      upcoming: [],
      goal: currentGoal(),
      progress: pool.progress,
      justUnlocked: false,
      justUnlockedLabels: [],
      gradeUp: null,

      start() {
        // Entering the Stage (§7.2): begins a fresh session, or resumes the
        // live one when the Stage was only left temporarily — the MIDI gate
        // raised by an unplug (§6.1) or the session sheet opened over it. A
        // resumed session keeps its count and tallies and is dealt a fresh
        // prompt (Song counts a fresh progression in, as pause() documents).
        // Idempotent under StrictMode's double-mount and never runs over an
        // open Report.
        if (get().report !== null) return
        // Played before the session, or while it was paused, so not a leg's
        // (§5.3).
        if (paused || !sessionLive) flushActivity()
        paused = false
        if (sessionLive) {
          if (get().prompt !== null || get().find !== null) return
        } else {
          resetSession()
          sessionLive = true
        }
        if (get().mode === 'song') {
          songEngine.start(songPoolOf(pool))
          return
        }
        // Practice waits for the player before the clock starts (§7.3). Learn
        // is stats-neutral (§5) and Song counts itself in (§6.5), so neither
        // gains anything from a gate — they deal straight away.
        dealOrGate()
      },

      ready() {
        if (!sessionLive || paused || !get().awaitingReady) return
        stopPreview()
        set({ awaitingReady: false })
        nextPrompt() // stamps shownAt (§6.2) — the gate's whole purpose
      },

      onHeldChange(held: ReadonlySet<number>) {
        touchActivity()
        heldNow = held
        // Any note answers the ready gate (§7.3). The machine still sees the
        // held set first — it judges nothing while idle, but knowing what's
        // down means the prompt the gate deals arms only once that key is
        // released (§6.2 step 1), like every other prompt.
        if (get().awaitingReady) {
          machine.heldChange(held)
          finder.heldChange(held)
          if (held.size > 0) get().ready()
          return
        }
        if (get().mode === 'songsByEar') {
          machine.heldChange(held)
          finder.heldChange(held)
          return
        }
        if (get().mode === 'song') {
          songHeld = held
          songEngine.heldChange(held)
          set({ hint: songWrongHint(get().song) })
          return
        }
        machine.heldChange(held)
      },

      setSide(next: Side) {
        if (next === side || sessionLive) return
        const id = chosen[next] ?? sidePresets(next, get().diatonicKey)[0]?.id
        if (id === undefined) return
        side = next
        // No Song, Ear or Smooth on the Scales side (§7.1).
        if (side === 'scales' && MODE_POLICY[get().mode].chordsOnly) {
          set({ mode: 'free' })
        }
        applySelection(id, get().diatonicKey)
      },

      setPreset(id: string) {
        if (id === get().presetId) return
        if (!get().presets.some((p) => p.id === id)) return
        applySelection(id, get().diatonicKey)
      },

      setDiatonicKey(key: PitchClass) {
        const sanitized = sanitizeDiatonicKey(key)
        if (sanitized === get().diatonicKey) return
        const active = get().presets.find((p) => p.id === get().presetId)
        if (active?.pool.kind === 'diatonic') {
          applySelection(get().presetId, sanitized)
        } else {
          // Key picker is only shown for the diatonic preset, but keep the
          // state coherent if it's ever set another way.
          saveSelection(sanitized)
          set({
            diatonicKey: sanitized,
            presets: sidePresets(side, sanitized),
          })
        }
      },

      setMode(mode: SessionMode) {
        if (mode === get().mode) return
        if (MODE_POLICY[mode].chordsOnly && side === 'scales') return // §7.1
        const leavingSong = get().mode === 'song'
        // The current prompt is replaced so a Learn reveal can't be answered
        // for Practice credit.
        dealer.narrowed() // worstOnly/the learn set are per-mode
        // Leaving the mode ends the run (§7.3). Only Practice can break a
        // streak — Learn records no outcome at all and Song is clock-paced —
        // so without this a detour parks the count and hands it back intact,
        // which is a free pass on a counter nothing else forgives.
        if (get().firstTryStreak > 0) set({ firstTryStreak: 0 })
        if (!sessionLive) {
          set({ mode })
          publishLearnProgress()
          return
        }
        if (mode === 'song') {
          stopPreview()
          finder.stop()
          machine.stop() // clears phase/hint/reactionMs via onState
          set({ mode, upcoming: [] })
          publishLearnProgress()
          songEngine.start(songPoolOf(pool))
          return
        }
        set({ mode })
        // Switching into Learn mid-session starts its loop from the reps it has
        // taken so far — none, unless the session began in Learn (§5.4).
        publishLearnProgress()
        if (leavingSong) leaveSong()
        finder.stop()
        dealOrGate()
      },

      setWorstOnly(on: boolean) {
        if (on === get().worstOnly) return
        // Free practice only — not rendered elsewhere, but stay safe.
        if (!MODE_POLICY[get().mode].supportsWorstOnly) return
        dealer.narrowed()
        set({ worstOnly: on })
        if (sessionLive) dealOrGate()
      },

      setLearnSelection(chordKeys: readonly string[]) {
        const selection = pool.sanitizeLearnSet(chordKeys)
        const current = get().learnSelection
        if (
          selection.length === current.length &&
          selection.every((key, i) => key === current[i])
        ) {
          return
        }
        dealer.narrowed()
        set({ learnSelection: selection })
        publishLearnProgress()
        if (sessionLive && MODE_POLICY[get().mode].hasLearnLoop) dealOrGate()
      },

      setSessionLength(length: SessionLength) {
        set({ sessionLength: sanitizeSessionLength(length) })
      },

      setSongStep(step: number) {
        const record = songsByEar.record
        const next = atStep(record, step)
        if (next !== record) saveSongs(next)
      },

      endSession() {
        // The End button (§7.2), any mode, any time: build the Report (or none
        // if nothing played). With no session there is nothing to report: the
        // no-keyboard screen (§6.1) can be left before one ever started, and
        // what is still in the run is the last session's.
        if (get().report !== null || !sessionLive) return
        concludeSession()
      },

      discardSession() {
        // Start / Go again (§7.2): whatever was in flight is abandoned with no
        // Report, so the next start() begins fresh rather than resuming.
        if (!sessionLive) return
        haltSession()
      },

      dismissReport() {
        set({ report: null })
      },

      pause() {
        flushActivity() // the session's own minutes, while it still is
        paused = sessionLive
        chain = null
        stopPreview()
        if (get().find !== null) {
          // The song waits where it is: start() plays it again.
          finder.pause()
          flushActivity()
          set({ find: null, hint: null })
          return
        }
        if (get().prompt === null) return
        if (get().mode === 'song') {
          // Halt the clock; the in-flight bar is abandoned silently and a
          // fresh progression counts in on return (start()).
          leaveSong()
          set({ prompt: null })
          return
        }
        machine.stop()
        set({ prompt: null })
      },

      countActivity() {
        touchActivity()
      },

      refreshGoal() {
        flushActivity()
      },

      refreshLibrary() {
        const current = get()
        // Re-resolving picks up the edit whole: new rules and spellings, a
        // pool grown or shrunk under its saved unlock progress (reconciled
        // §5), or a fallback if the active preset vanished.
        const before = pool
        pool = resolvePool(current.presetId, current.diatonicKey)
        persistReconciliation()
        invalidateDaily() // a custom preset's passed chords can move with it
        if (pool.presetId === current.presetId) {
          // A pool grown under a fully passed record fills the learning window
          // on the spot (§5.1) — an unlock like a pass's, held like one. The preview
          // goes either way: an edit can change rules or spellings even when
          // the preset itself is unchanged.
          dealer.unlocked(pool.openedSince(before))
          dealer.narrowed()
        } else {
          // The active preset vanished (deleted, or now empty) — the
          // resolver fell back; remember the fallback like any selection.
          dealer.repooled()
          chosen[side] = pool.presetId
          saveSelection(current.diatonicKey)
        }
        set({
          presets: sidePresets(side, current.diatonicKey),
          presetId: pool.presetId,
          progress: pool.progress,
        })
        syncLearnSelection() // an edit can take a selected chord out of the pool
        // Paused (settings/Progress open) or outside a session means no
        // prompt to refresh; a live prompt/song is redealt so it can't
        // reference deleted content.
        if (!sessionLive) return
        if (get().mode === 'song') {
          songEngine.setPool(songPoolOf(pool)) // no-ops while paused
        } else if (get().prompt !== null) {
          nextPrompt()
        }
      },

      adoptSaved() {
        publishGoal()
        set({ songsByEar: songsByEar.record })
        invalidateDaily()
        ordersByFifths = settings().unlockByFifths // carried over there already
        const before = pool
        const next = resolvePool(before.presetId, get().diatonicKey)
        // The combos too: a hand picked there moves them alone (§3.3).
        const savedIn = ({ chordOrder, progressRecord, combos }: Pool) =>
          JSON.stringify([chordOrder, progressRecord, combos.map(comboKey)])
        if (savedIn(next) === savedIn(before)) return
        pool = next
        persistReconciliation()
        dealer.unlocked(pool.openedSince(before))
        dealer.narrowed()
        set({ progress: pool.progress })
        syncLearnSelection()
      },

      resetPresetProgress(presetId: string) {
        progressStore.reset(presetId)
        invalidateDaily() // any preset's wipe empties its share of §5.3
        if (presetId !== pool.presetId) return
        pool = resolvePool(get().presetId, get().diatonicKey)
        persistReconciliation()
        dealer.repooled() // the wipe re-locks what it held anyway
        clearUnlockFlash()
        clearGradeFlash()
        set({
          progress: pool.progress,
          justUnlocked: false,
          justUnlockedLabels: [],
        })
        resetLearnSelection() // the wipe re-locks chords the set may name
        // Song isn't gated (§6.5) and a paused store has no prompt to
        // re-deal; a live Learn/Practice prompt redeals from the narrowed
        // pool so a now-locked chord isn't left on screen.
        if (get().mode !== 'song' && get().prompt !== null) nextPrompt()
      },

      refreshUnlockOrder() {
        // Every preset's passes follow their chords onto the new order first,
        // as only this moment knows both (§5.1).
        const { unlockByFifths, learningAtOnce } = settings()
        if (unlockByFifths !== ordersByFifths) {
          for (const preset of sidePresets('chords', get().diatonicKey)) {
            const record = progressStore.get(preset.id)
            if (record === null || preset.pool.kind !== 'product') continue
            const { combos } = expandPreset(preset, voicings())
            const carried = reorderProgress(
              unlockOrderOf(preset, combos, ordersByFifths),
              unlockOrderOf(preset, combos, unlockByFifths),
              record,
              learningAtOnce,
            )
            progressStore.set(preset.id, carried)
          }
          ordersByFifths = unlockByFifths
        }
        // The order setting feeds resolution, so re-resolving picks it up.
        pool = resolvePool(get().presetId, get().diatonicKey)
        persistReconciliation()
        dealer.repooled() // the frontier now names different chords
        invalidateDaily()
        clearUnlockFlash()
        clearGradeFlash()
        set({
          progress: pool.progress,
          justUnlocked: false,
          justUnlockedLabels: [],
        })
        // Which chords are in play and waiting moves with the order (§5.1).
        resetLearnSelection()
        // Usually toggled from Settings while paused (no prompt); a live
        // Learn/Practice prompt redeals from the reordered unlocked set.
        if (get().mode !== 'song' && get().prompt !== null) nextPrompt()
      },

      refreshLearningWindow() {
        // The window feeds resolution, whose reconcile settles the record
        // against it — so re-resolving opens whatever a raise made room for.
        const before = pool
        pool = resolvePool(get().presetId, get().diatonicKey)
        const opened = pool.openedSince(before)
        // Written whether or not a record was stored: a fresh preset has none
        // to reconcile, but what opened is progress like a pass's.
        if (opened.length > 0) {
          progressStore.set(pool.presetId, pool.progressRecord)
        }
        // Held for the next session like any other unlock (§5.1), and the
        // learn set picks the new items up.
        dealer.unlocked(opened)
        set({ progress: pool.progress })
        if (opened.length > 0) resetLearnSelection()
      },

      refreshHand(of: Side) {
        invalidateDaily() // that side's leg deals the chosen hands too
        if (side !== of) return
        // The items and their order don't move — a hand is a combo, not an
        // item — so the record stands; the combos under it re-expand.
        pool = resolvePool(get().presetId, get().diatonicKey)
        dealer.narrowed()
        // A new snapshot, so Home's In play row re-folds its grades over
        // the hands now dealt.
        set({ progress: pool.progress })
        publishLearnProgress() // what one hand rehearsed, the other hasn't
        // Set from the sheet or Settings, so usually with no prompt up; a
        // live one redeals so its hand is one the setting deals.
        if (sessionLive && get().mode !== 'song' && get().prompt !== null) {
          nextPrompt()
        }
      },

      chordPassStatus() {
        return pool.passList()
      },

      activePool() {
        return pool
      },

      saveProgress(record: PresetProgressRecord, presetId = pool.presetId) {
        if (presetId !== pool.presetId) {
          progressStore.set(presetId, record)
          invalidateDaily()
          return
        }
        applyManualProgress(pool.withProgress(record))
      },

      setChordAside(chordKey: string) {
        const next = pool.setAside(chordKey)
        // Setting aside an item still waiting opens the next in its place
        // (§5.2). That is an unlock like a pass's, so a session paused under
        // it holds it for the next one (§5.1) — a new session starts
        // with nothing held anyway.
        dealer.unlocked(next.openedSince(pool))
        applyManualProgress(next)
      },

      openChordForPlay(chordKey: string) {
        // Opened by hand, so nothing is held: the player asked for it now.
        applyManualProgress(pool.open(chordKey))
      },

      passedChordCount() {
        return dailyChordCount(currentDailyPool())
      },

      passedCounts() {
        return {
          chords: dailyChordCount(dailyPoolOf('chords')),
          scales: dailyChordCount(dailyPoolOf('scales')),
        }
      },

      dailyPlan() {
        return {
          capMinutes: settings().dailyCapMinutes,
          chordShare: settings().dailyChordShare,
          passed: get().passedCounts(),
          playedToday: activity.todayDailyMinutes(),
        }
      },

      prepareDaily() {
        if (sessionLive) return false
        const plan = get().dailyPlan()
        const leg = dueDailyLeg(plan)
        const other: Side = side === 'chords' ? 'scales' : 'chords'
        const target =
          leg ??
          (plan.passed[side] > 0 ? side : plan.passed[other] > 0 ? other : null)
        if (target === null) return false
        dailyKeepGoing = leg === null
        // Only the first session of a run records it: the Report's hand-on to
        // the next leg must not overwrite where Home was.
        dailyReturnSide ??= side
        get().setSide(target)
        get().setMode('daily')
        return true
      },

      returnFromDaily() {
        if (dailyReturnSide === null || sessionLive) return
        const back = dailyReturnSide
        dailyReturnSide = null
        get().setSide(back)
      },
    }
  })
}

// The app singleton folds the Phase 9 custom library into generation; the
// factory defaults stay built-ins-only so tests are isolated from the
// shared appStorage singleton.
const appPresets = (diatonicKey: PitchClass): readonly Preset[] => [
  ...allBuiltInPresets(diatonicKey),
  ...libraryStore.getState().customPresets,
]
const appVoicings = (): VoicingLibrary =>
  voicingLibrary(libraryStore.getState().customRules)

export const practiceStore = createPracticeStore({
  presets: appPresets,
  voicings: appVoicings,
  days: allDays,
})

// Resolving a pool the app hasn't switched to (§7.2): what the session sheet
// asks about the preset it has *drafted*, and what Home asks about the active
// one when the answer isn't already reactive state. Bound to the same sources
// as the store, so a draft sees the custom library too. Questions about the
// *live* pool go through the store instead — its `progress` is what tells the
// screens when to ask again.
const appProgress = new PersistedPresetProgress(appStorage)

export const resolveAppPool = createPoolResolver({
  presets: appPresets,
  voicings: appVoicings,
  storedProgress: (presetId) => appProgress.get(presetId),
  unlockByFifths: () => settingsStore.getState().settings.unlockByFifths,
  learningAtOnce: () => settingsStore.getState().settings.learningAtOnce,
  stats: new PersistedComboStats(appStorage),
  scaleHands: () => scaleHandsOf(settingsStore.getState().settings.scaleHand),
  chordHands: () => chordHandsOf(settingsStore.getState().settings.chordHand),
})

// An edit can move a custom preset's items around its unlock order, so each
// edited preset's stored progress follows its items first (§5.1) — for every
// preset, not just the active one, since only this moment knows both orders.
function carryCustomProgress(
  next: LibraryStoreState,
  prev: LibraryStoreState,
): void {
  const rulesEdited = next.customRules !== prev.customRules
  const before = voicingLibrary(prev.customRules)
  const after = voicingLibrary(next.customRules)
  const { unlockByFifths, learningAtOnce } = settingsStore.getState().settings
  for (const preset of next.customPresets) {
    const old = prev.customPresets.find((p) => p.id === preset.id)
    const record = appProgress.get(preset.id)
    if (old === undefined || record === null) continue
    if (old === preset && !rulesEdited) continue
    const carried = carryProgressAcrossEdit(
      { preset: old, voicings: before },
      { preset, voicings: after },
      record,
      unlockByFifths,
      learningAtOnce,
    )
    if (JSON.stringify(carried) !== JSON.stringify(record)) {
      appProgress.set(preset.id, carried)
    }
  }
}

// Library edits (create/edit/delete/import) re-resolve immediately. One made
// in another window has had its progress carried there already.
let adopting = false
libraryStore.subscribe((next, prev) => {
  // A progression of the player's own is no part of any pool (§6.5).
  if (
    next.customRules === prev.customRules &&
    next.customPresets === prev.customPresets
  ) {
    return
  }
  if (!adopting) carryCustomProgress(next, prev)
  practiceStore.getState().refreshLibrary()
})

// Another window saved: the settings and library first, since the pool is
// resolved from them.
appStorage.onAdopt(() => {
  adopting = true
  try {
    settingsStore.getState().reload()
    libraryStore.getState().reload()
  } finally {
    adopting = false
  }
  practiceStore.getState().adoptSaved()
})

export function usePractice<T>(selector: (state: PracticeStoreState) => T): T {
  return useStore(practiceStore, selector)
}
