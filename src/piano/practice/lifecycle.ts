import {
  isDefinitivelyUnsatisfiable,
  isScaleBlockDefinitivelyUnsatisfiable,
  matches,
  matchesScaleBlock,
  requiredNoteCount,
  scaleBlockNoteCount,
} from '../theory'
import type { EarSound } from './ear'
import type { MixUp } from './earSounds'
import { computeHint, REVEAL_AFTER_MISSES, type Hint } from './hints'
import type { Prompt } from './prompts'
import type { PracticeSettings } from './settings'
import {
  isSmoothPrompt,
  mayStayDown,
  smoothHint,
  smoothMatches,
} from './smooth'
import { HEAR_OUT_MS, readWrongNotes, type WrongNote } from './wrongNotes'

// The §6.2 attempt lifecycle as an explicit state machine — pure TS, no
// DOM/MIDI; timers are plain setTimeout/clearTimeout so tests drive it with
// fake timers. It judges the held *set*, so it takes chords and `block`
// scales; runs have their own machine (runLifecycle.ts, §6.6) reporting the
// same state, and judge.ts picks between them.
//
// - 'awaiting-release': prompt shown, keys still down — arms only once all
//   keys are released, so held-over notes never judge the new prompt (step 1).
//   A smooth change waits only for those the new chord doesn't have, here and
//   after a miss (§6.10).
// - 'armed': judged on every held-set change (step 2). Releasing all keys
//   before any judgment abandons the attempt silently (step 3).
// - 'missed': ✘ latched, hint shown per stage (§6.4); input is ignored until
//   all keys are released, which starts a new attempt on the same prompt.
// - 'advancing': ✔ shown; input is ignored until the auto-advance timer asks
//   the host for the next prompt.
export type AttemptPhase =
  'idle' | 'awaiting-release' | 'armed' | 'missed' | 'advancing'

export interface LifecycleState {
  phase: AttemptPhase
  // Prompt shown → correct match, retries included (§7).
  reactionMs: number | null
  // Misses on the current prompt; drives the hint stage (§6.4) and, from
  // Phase 6, first-try accuracy.
  missCount: number
  hint: Hint | null
  // A run's progress (§6.6); null for anything judged as a set.
  run: RunProgress | null
}

// How far a run has got (§6.4, §6.6): the run in the octave its first note
// fixed — the prompt's example until then — and how many of its notes have
// been played correctly, so notes[played] is the one it waits on.
export interface RunProgress {
  notes: readonly number[]
  played: number
}

export interface LifecycleHost {
  // Read at every judgment so settings changes apply immediately.
  settings(): PracticeSettings
  now(): number
  onState(state: LifecycleState): void
  // The machine wants the next prompt (the auto-advance elapsed); the host
  // responds by calling promptShown().
  onAdvance(): void
  // Whether miss escalation may reach the §6.4 reveal stage. Learn mode
  // answers false — the example is overlaid from the start, so misses stay
  // at the wrong-keys/constraint stage. Omitted means true.
  revealOnMisses?(): boolean
  // By ear (§6.7): play the hidden chord, or null to cut it off.
  onSound?(sound: EarSound | null): void
  // By ear: the hidden chord was taken for another one (§6.7).
  onMixUp?(mixUp: MixUp): void
  // A miss put these in place of right notes (§6.4, What you play instead).
  onWrongNotes?(wrong: readonly WrongNote[]): void
}

export class AttemptLifecycle {
  private readonly host: LifecycleHost
  private prompt: Prompt | null = null
  private held: ReadonlySet<number> = new Set()
  // Those still down of the keys an attempt began with, which only a smooth
  // change begins with any (§6.10).
  private kept: ReadonlySet<number> = new Set()
  private shownAt = 0
  private phase: AttemptPhase = 'idle'
  private reactionMs: number | null = null
  private missCount = 0
  private hint: Hint | null = null
  private stallTimer: ReturnType<typeof setTimeout> | null = null
  private advanceTimer: ReturnType<typeof setTimeout> | null = null
  // The keys of the prompt's first miss while its shape is still landing.
  private landing: Set<number> | null = null
  private landingTimer: ReturnType<typeof setTimeout> | null = null

  constructor(host: LifecycleHost) {
    this.host = host
  }

  get state(): LifecycleState {
    return {
      phase: this.phase,
      reactionMs: this.reactionMs,
      missCount: this.missCount,
      hint: this.hint,
      run: null,
    }
  }

  promptShown(prompt: Prompt): void {
    this.clearStall()
    this.clearAdvance()
    this.clearLanding()
    this.prompt = prompt
    this.shownAt = this.host.now()
    this.missCount = 0
    this.hint = null
    this.reactionMs = null
    this.kept = new Set()
    // §6.2 step 1: arm only once all keys are released.
    this.phase = this.held.size === 0 ? 'armed' : 'awaiting-release'
    this.emit()
  }

  heldChange(held: ReadonlySet<number>): void {
    this.held = held
    this.hearOut(held)
    switch (this.phase) {
      case 'idle':
      case 'advancing': // notes during the advance window are ignored (step 2)
        return
      case 'awaiting-release':
      case 'missed': // releasing all keys starts a new attempt (step 3)
        // A smooth change keeps the notes both chords share down (§6.10), so
        // letting go of the others is release enough.
        if (
          held.size === 0 ||
          (this.prompt !== null &&
            isSmoothPrompt(this.prompt) &&
            mayStayDown(held, this.prompt))
        ) {
          this.phase = 'armed'
          this.kept = held
          this.emit()
          this.judge(held)
        }
        return
      case 'armed':
        this.judge(held)
        return
    }
  }

  // Halt without advancing — the practice flow is leaving (a non-Stage view
  // opened, or the session ended). All timers die; held keys are still
  // tracked so the next promptShown() arms correctly.
  stop(): void {
    this.clearStall()
    this.clearAdvance()
    this.clearLanding()
    this.prompt = null
    this.phase = 'idle'
    this.reactionMs = null
    this.missCount = 0
    this.hint = null
    this.emit()
  }

  private judge(held: ReadonlySet<number>): void {
    const prompt = this.prompt
    if (!prompt) return
    this.clearStall() // any change restarts the stall clock
    if (this.kept.size > 0) {
      this.kept = new Set([...this.kept].filter((note) => held.has(note)))
    }
    if (held.size === 0) return // silent abandon: no judgment, no hint stage
    const settings = this.host.settings()

    if (heldMatches(held, prompt, settings, this.missCount)) {
      this.reactionMs = this.host.now() - this.shownAt
      this.hint = null // the ✔ flash replaces any hint overlay
      this.phase = 'advancing'
      this.advanceTimer = setTimeout(() => {
        this.advanceTimer = null
        this.host.onAdvance()
      }, settings.autoAdvanceMs)
      this.emit()
      return
    }

    // Nothing played yet, only kept down: no wrong answer.
    if (this.kept.size === held.size) return

    if (heldIsDefinitivelyUnsatisfiable(held, prompt, settings)) {
      this.miss(settings)
      return
    }

    // Stall (§6.2): enough keys for a full attempt, wrong, and unchanged for
    // the judgment delay. Smaller sets are still being built up — never
    // stalled. "Full" is the chord's tone count for constraint rules, the
    // pattern's own note count for pattern rules (which may differ), or one
    // note per degree for a block scale.
    if (held.size >= fullAttemptSize(prompt)) {
      this.stallTimer = setTimeout(() => {
        this.stallTimer = null
        if (this.phase === 'armed') this.miss(this.host.settings())
      }, settings.judgmentDelayMs)
    }
  }

  private miss(settings: PracticeSettings): void {
    if (!this.prompt) return
    this.missCount += 1
    const stage =
      (this.host.revealOnMisses?.() ?? true)
        ? this.missCount
        : Math.min(this.missCount, REVEAL_AFTER_MISSES - 1)
    this.hint = isSmoothPrompt(this.prompt)
      ? smoothHint(stage, this.held, this.prompt, settings)
      : computeHint(stage, this.held, this.prompt, settings)
    this.phase = 'missed'
    this.emit()
    // Only the first miss is what the player took the answer to be; after it
    // they are searching. It lands on the first wrong key, before the rest.
    if (this.missCount > 1) return
    this.landing = new Set(this.held)
    this.landingTimer = setTimeout(() => this.landed(), HEAR_OUT_MS)
  }

  private hearOut(held: ReadonlySet<number>): void {
    if (this.landing === null) return
    if (held.size === 0) this.landed()
    else held.forEach((note) => this.landing?.add(note))
  }

  private landed(): void {
    const { landing, prompt } = this
    this.clearLanding()
    if (landing === null || prompt === null) return
    const wrong = readWrongNotes(landing, prompt)
    if (wrong.length > 0) this.host.onWrongNotes?.(wrong)
  }

  private clearLanding(): void {
    if (this.landingTimer !== null) clearTimeout(this.landingTimer)
    this.landingTimer = null
    this.landing = null
  }

  private clearStall(): void {
    if (this.stallTimer !== null) {
      clearTimeout(this.stallTimer)
      this.stallTimer = null
    }
  }

  private clearAdvance(): void {
    if (this.advanceTimer !== null) {
      clearTimeout(this.advanceTimer)
      this.advanceTimer = null
    }
  }

  private emit(): void {
    this.host.onState(this.state)
  }
}

// The set judged against its prompt: a chord's voicing rule (§6.3), the shapes
// nearest to the last one (§6.10), or a block scale's own rule. A run never
// reaches this machine (judge.ts).
function heldMatches(
  held: ReadonlySet<number>,
  prompt: Prompt,
  settings: PracticeSettings,
  missCount: number,
): boolean {
  if (isSmoothPrompt(prompt)) {
    return smoothMatches(held, prompt, settings, missCount)
  }
  return prompt.kind === 'chord'
    ? matches(held, prompt.chord, prompt.voicing, settings)
    : matchesScaleBlock(held, prompt.scale)
}

function heldIsDefinitivelyUnsatisfiable(
  held: ReadonlySet<number>,
  prompt: Prompt,
  settings: PracticeSettings,
): boolean {
  return prompt.kind === 'chord'
    ? isDefinitivelyUnsatisfiable(held, prompt.chord, prompt.voicing, settings)
    : isScaleBlockDefinitivelyUnsatisfiable(held, prompt.scale)
}

function fullAttemptSize(prompt: Prompt): number {
  return prompt.kind === 'chord'
    ? requiredNoteCount(prompt.chord, prompt.voicing)
    : scaleBlockNoteCount(prompt.scale)
}
