import { gradeScaleOf, type PromptOutcome } from './stats'

// Session modes (PIANO.md §7): Learn shows the example voicing from the
// start and is stats-neutral — completed prompts feed neither the per-combo
// records nor the session tallies (§5), though active minutes still count.
// The two practice modes hide the voicing and record everything: **daily**
// drills every chord already passed, across every preset, under a time cap
// (§5.3), and **free** is the configured drill — a preset, its unlock gate and
// its narrows, at whatever length was picked (§7.2). Song (§6.5) is
// clock-paced: a looped diatonic progression judged per bar.
// **Ear** (§6.7) plays a chord instead of naming it, over the preset's passed
// chords, and keeps its results apart. **songsByEar** (§6.7) plays a whole
// progression in a key, whatever the preset, to be found chord by chord.
// **Smooth** (§6.10) goes from one passed chord to the nearest inversion of
// the next.
export type SessionMode =
  'learn' | 'daily' | 'free' | 'song' | 'ear' | 'songsByEar' | 'smooth'

// What each mode *does*, as data (§7). The modes differ at a couple of dozen
// decision points — whether a rep moves the unlock queue, which stats it lands
// in, whether the ✔ pill may announce a pass — and those differences used to
// be spelled as `mode === '…'` at each point, so what a mode is could only be
// read by finding all of them, and adding one meant finding them again.
//
// Deliberately *not* here: the branches that pick which engine to drive
// (Song's clock beside the self-paced attempt machine) and which pool to
// generate from. Those have a different body per mode rather than a shared
// body under a trait test, so a field would rename the condition and remove
// nothing — they still name Song and daily and Learn outright.
export interface ModePolicy {
  // Which length ends the session (§7.2), resolved by effectiveLength below:
  // the length drafted in the session sheet, the persisted daily cap (§5.3),
  // or none at all — Learn ends on its set (§5.4) and Song on the End button.
  length: 'drafted' | 'dailyCap' | 'none'
  // Where a completed self-paced rep lands: the persisted per-combo records,
  // or the learn loop's session-local ones (§5.4). `null` is Song and songs by
  // ear, whose bars and chords are recorded through paths of their own (§6.5,
  // §6.7).
  statsSource: 'persisted' | 'session' | null
  // Does the first prompt wait for the player (§7.3)? Only worth a gate where
  // a time-to-correct is being recorded against the walk-up to the keyboard.
  gatesOnReady: boolean
  // Does a first-try ✔ carry the combo streak (§7.3)?
  streaks: boolean
  // Is a rep judged on pace — the ✔ pill's slow/fast chips (§7.3)?
  graded: boolean
  // Is the example voicing shown from the start (§7), rather than earned at
  // the miss-3 reveal (§6.4)?
  revealsAnswer: boolean
  // Does a completed rep move the §5 unlock queue — and, with it, does the
  // mode govern the selected preset's pool at all (the §5.2 set-aside offer)?
  // Only free practice: daily draws from every preset at once and has nothing
  // left to pass (§5.3).
  movesUnlockProgress: boolean
  // May the ✔ pill announce a chord reaching the pass bar (§7.3)?
  announcesPassed: boolean
  // May it announce a combo climbing a grade (§7.3)?
  announcesGradeUp: boolean
  // May it announce a selected chord reaching the loop's bar (§5.4)?
  announcesRehearsed: boolean
  // Does the mode offer "worst chords only" (§5/§7)?
  supportsWorstOnly: boolean
  // Is a chord asked of the hand the player declared (§3.3)? Not in Song, where
  // the hands share the work, nor by ear, which is about the sound, nor in
  // Smooth, which is about the shape.
  asksHand: boolean
  // Does the mode run the learn loop (§5.4): a chosen chord set, graded on the
  // session's own reps, that ends the session once it is rehearsed?
  hasLearnLoop: boolean
  // Is the mode clock-paced (§6.5)? Read where presentation turns on it — the
  // Stage's counters, the unlock toast — never to pick an engine.
  clockPaced: boolean
  // Is the chord heard rather than named (§6.7)? Its results are then counted
  // and compared apart, nothing coming up is shown, and the same chord may
  // come twice running, or a small pool would give the next one away.
  byEar: boolean
  // Does each chord start from the shape just played (§6.10)? Results are
  // counted and compared apart, as by ear.
  smooth: boolean
  // Is it for chords alone, off the Scales side (§7.1)?
  chordsOnly: boolean
}

export const MODE_POLICY: Record<SessionMode, ModePolicy> = {
  learn: {
    length: 'none',
    statsSource: 'session',
    gatesOnReady: false,
    streaks: false,
    graded: false,
    revealsAnswer: true,
    movesUnlockProgress: false,
    announcesPassed: false,
    announcesGradeUp: false,
    announcesRehearsed: true,
    supportsWorstOnly: false,
    asksHand: true,
    hasLearnLoop: true,
    clockPaced: false,
    byEar: false,
    smooth: false,
    chordsOnly: false,
  },
  daily: {
    length: 'dailyCap',
    statsSource: 'persisted',
    gatesOnReady: true,
    streaks: true,
    graded: true,
    revealsAnswer: false,
    movesUnlockProgress: false,
    announcesPassed: false,
    announcesGradeUp: true,
    announcesRehearsed: false,
    supportsWorstOnly: false,
    asksHand: true,
    hasLearnLoop: false,
    clockPaced: false,
    byEar: false,
    smooth: false,
    chordsOnly: false,
  },
  free: {
    length: 'drafted',
    statsSource: 'persisted',
    gatesOnReady: true,
    streaks: true,
    graded: true,
    revealsAnswer: false,
    movesUnlockProgress: true,
    announcesPassed: true,
    announcesGradeUp: true,
    announcesRehearsed: false,
    supportsWorstOnly: true,
    asksHand: true,
    hasLearnLoop: false,
    clockPaced: false,
    byEar: false,
    smooth: false,
    chordsOnly: false,
  },
  song: {
    length: 'none',
    statsSource: null,
    gatesOnReady: false,
    streaks: false,
    graded: false,
    revealsAnswer: false,
    movesUnlockProgress: false,
    announcesPassed: false,
    announcesGradeUp: false,
    announcesRehearsed: false,
    supportsWorstOnly: false,
    asksHand: false,
    hasLearnLoop: false,
    clockPaced: true,
    byEar: false,
    smooth: false,
    chordsOnly: true,
  },
  ear: {
    length: 'drafted',
    statsSource: 'persisted',
    gatesOnReady: true,
    streaks: false,
    graded: true,
    revealsAnswer: false,
    movesUnlockProgress: false,
    announcesPassed: false,
    // A by-ear letter isn't shown anywhere yet, and "C maj grade up" would
    // read as the one Home shows.
    announcesGradeUp: false,
    announcesRehearsed: false,
    supportsWorstOnly: false,
    asksHand: false,
    hasLearnLoop: false,
    clockPaced: false,
    byEar: true,
    smooth: false,
    chordsOnly: true,
  },
  smooth: {
    length: 'drafted',
    statsSource: 'persisted',
    // Its first chord only places the hand and isn't timed, which is the gate.
    gatesOnReady: false,
    streaks: false,
    graded: true,
    revealsAnswer: false,
    movesUnlockProgress: false,
    announcesPassed: false,
    // As by ear: "C maj grade up" would read as the letter Home shows.
    announcesGradeUp: false,
    announcesRehearsed: false,
    supportsWorstOnly: false,
    asksHand: false,
    hasLearnLoop: false,
    clockPaced: false,
    byEar: false,
    smooth: true,
    chordsOnly: true,
  },
  songsByEar: {
    length: 'drafted',
    statsSource: null,
    gatesOnReady: true,
    streaks: false,
    graded: false,
    revealsAnswer: false,
    movesUnlockProgress: false,
    announcesPassed: false,
    announcesGradeUp: false,
    announcesRehearsed: false,
    supportsWorstOnly: false,
    asksHand: false,
    hasLearnLoop: false,
    clockPaced: false,
    // Its chords don't come from the preset, which is what this is about.
    byEar: false,
    smooth: false,
    chordsOnly: true,
  },
}

// Session length (§7.2) is a count of **prompts** or of **active minutes** —
// the same minutes the daily goal measures (§7.6), so a session that is only
// half played out doesn't run out while nobody is at the keyboard. `null` is
// unlimited (∞) either way. Session-only (resets on reload), applies to free
// practice, Ear and Smooth; Song ignores it (it runs until ended) and daily practice
// takes its cap from the persisted setting instead (§5.3).
export type SessionLengthUnit = 'prompts' | 'minutes'

export interface SessionLength {
  unit: SessionLengthUnit
  value: number | null
}

export const SESSION_PROMPT_LENGTHS: readonly number[] = [10, 20, 40]
export const SESSION_MINUTE_LENGTHS: readonly number[] = [5, 10, 15]

export const DEFAULT_SESSION_LENGTH: SessionLength = {
  unit: 'prompts',
  value: 20,
}

export function sanitizeSessionLength(value: unknown): SessionLength {
  if (typeof value !== 'object' || value === null) {
    return DEFAULT_SESSION_LENGTH
  }
  const raw = value as { unit?: unknown; value?: unknown }
  const unit: SessionLengthUnit = raw.unit === 'minutes' ? 'minutes' : 'prompts'
  if (raw.value === null) return { unit, value: null } // ∞
  if (
    typeof raw.value !== 'number' ||
    !Number.isFinite(raw.value) ||
    raw.value <= 0
  ) {
    return { unit, value: DEFAULT_SESSION_LENGTH.value }
  }
  return { unit, value: Math.round(raw.value) }
}

// Has a session reached its length? Asked between prompts, never mid-attempt
// (§7.2), so a timed session always finishes the rep on screen.
export function sessionLengthReached(
  length: SessionLength,
  done: number,
  activeMs: number,
): boolean {
  if (length.value === null) return false
  return length.unit === 'prompts'
    ? done >= length.value
    : activeMs >= length.value * 60_000
}

// A length that never runs out: what the modes ending on something other than
// a length (§7.2) resolve to, so the length check can be asked unconditionally.
export const UNLIMITED_LENGTH: SessionLength = { unit: 'prompts', value: null }

// What actually ends a session (§7.2), for a mode and the length drafted for
// it: daily practice runs to what is left of its leg, in active minutes, or
// without a length once today's legs are done (§5.3 — passed in, null for
// the latter), Learn
// to its chord set (§5.4) and Song to the End button, so only free practice,
// Ear and Smooth take the drafted length. Shared by the store's between-prompts check and the
// Stage's progress readout, which would otherwise each carry the rule.
export function effectiveLength(
  mode: SessionMode,
  drafted: SessionLength,
  dailyMinutes: number | null,
): SessionLength {
  switch (MODE_POLICY[mode].length) {
    case 'dailyCap':
      return { unit: 'minutes', value: dailyMinutes }
    case 'none':
      return UNLIMITED_LENGTH
    case 'drafted':
      return drafted
  }
}

// How long a first-try streak must run before the ✔ flash mentions it (§7.3)
// — below this it's noise, above it it's an achievement worth calling out.
export const FIRST_TRY_STREAK_DISPLAY_MIN = 10

// One recorded prompt in a session (§7.4): a self-paced Practice prompt, or a
// Song bar. Learn prompts never appear. The label is captured at
// completion time so the report doesn't need the preset's spelling context
// later. `timeToCorrectMs` is null for Song bars — a clock-paced bar has no
// "prompt shown → correct" span (§6.5), same convention as the per-combo
// stat records.
export interface SessionEvent {
  key: string
  label: string
  outcome: PromptOutcome
  timeToCorrectMs: number | null
  // A bar of a real progression (§6.5): the progression and the key it was in,
  // as the Report names them.
  inKey?: { progression: string; key: string }
  // The record of the chord a smooth change came from (§6.10).
  from?: string
}

// The §7 end-of-session summary: prompts played, first-try successes and the
// session's time figures, all scoped to the summarized session rather than the
// lifetime records. The Report (§7.4) builds on this via practice/report.ts.
export interface SessionSummary {
  prompts: number
  firstTrySuccesses: number
  // Sum / mean over prompts that carry a time sample (Song bars excluded).
  totalTimeToCorrectMs: number
  avgTimeToCorrectMs: number | null
  // The same mean with each prompt's time divided by its combo's grade scale
  // (§3.6) — what the session grade reads (§7.4), so a session of mixed
  // shapes grades on the footing its combos do. Equal to the plain mean for
  // chords.
  avgGradedTimeMs: number | null
}

export function summarizeSession(
  events: readonly SessionEvent[],
): SessionSummary {
  let firstTrySuccesses = 0
  let totalTimeToCorrectMs = 0
  let totalGradedTimeMs = 0
  let timedCount = 0
  for (const event of events) {
    if (event.timeToCorrectMs !== null) {
      totalTimeToCorrectMs += event.timeToCorrectMs
      totalGradedTimeMs += event.timeToCorrectMs / gradeScaleOf(event.key)
      timedCount += 1
    }
    firstTrySuccesses += event.outcome === 'first-try' ? 1 : 0
  }

  return {
    prompts: events.length,
    firstTrySuccesses,
    totalTimeToCorrectMs,
    avgTimeToCorrectMs:
      timedCount > 0 ? totalTimeToCorrectMs / timedCount : null,
    avgGradedTimeMs: timedCount > 0 ? totalGradedTimeMs / timedCount : null,
  }
}
