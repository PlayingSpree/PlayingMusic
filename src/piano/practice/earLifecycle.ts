import { requiredNoteCount } from '../theory'
import {
  EAR_BASS_MS,
  EAR_MAX_REPEATS,
  EAR_REPEAT_MS,
  EAR_SETTLE_MS,
  earHint,
  earMatches,
  earNameShown,
  type EarPrompt,
} from './ear'
import { mixUpOf } from './earSounds'
import type { Hint } from './hints'
import type { AttemptPhase, LifecycleHost, LifecycleState } from './lifecycle'

// The attempt lifecycle for a chord by ear (PIANO.md §6.7): the phases of the
// §6.2 machine, with the hidden chord's sound driven off them. It differs in
// what a judgment waits for. By name, one foreign key settles it; here the
// player is feeling for a sound, so only a whole chord, held still, is an
// answer — and the chord comes back after a wrong one, or a silence, so
// nothing in a session needs the mouse.
export class EarLifecycle {
  private readonly host: LifecycleHost
  private prompt: EarPrompt | null = null
  private held: ReadonlySet<number> = new Set()
  private phase: AttemptPhase = 'idle'
  // When the chord first sounded, bass aside. Null until it has been cued.
  private shownAt: number | null = null
  private reactionMs: number | null = null
  private missCount = 0
  private hint: Hint | null = null
  // When the held set began to match, while that waits to settle.
  private matchedAt: number | null = null
  private repeats = 0
  private judgeTimer: ReturnType<typeof setTimeout> | null = null
  private repeatTimer: ReturnType<typeof setTimeout> | null = null
  private advanceTimer: ReturnType<typeof setTimeout> | null = null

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

  // The chord waits for the last one's keys to come up, so it is never heard
  // through them.
  promptShown(prompt: EarPrompt): void {
    this.reset()
    this.prompt = prompt
    this.phase = this.held.size === 0 ? 'armed' : 'awaiting-release'
    this.emit()
    if (this.phase === 'armed') this.sound(true)
  }

  heldChange(held: ReadonlySet<number>): void {
    const grew = held.size > this.held.size
    this.held = held
    switch (this.phase) {
      case 'idle':
      case 'advancing':
        return
      case 'awaiting-release':
      case 'missed':
        if (held.size === 0) {
          const opening = this.phase === 'awaiting-release'
          this.phase = 'armed'
          this.emit()
          this.sound(opening)
        }
        return
      case 'armed':
        this.judge(held, grew)
        return
    }
  }

  stop(): void {
    this.reset()
    this.prompt = null
    this.phase = 'idle'
    this.host.onSound?.(null)
    this.emit()
  }

  private judge(held: ReadonlySet<number>, grew: boolean): void {
    const prompt = this.prompt
    if (!prompt) return
    this.clearTimers()
    this.repeats = 0
    // Lifting off a match that hadn't settled is how a short chord ends.
    if (this.matchedAt !== null && !grew) {
      this.correct(this.matchedAt)
      return
    }
    const settings = this.host.settings()
    if (earMatches(held, prompt, settings)) {
      const at = (this.matchedAt ??= this.host.now())
      this.judgeTimer = setTimeout(() => this.correct(at), EAR_SETTLE_MS)
      return
    }
    this.matchedAt = null
    if (held.size === 0) {
      this.repeatAfter(EAR_REPEAT_MS)
      return
    }
    if (held.size >= requiredNoteCount(prompt.chord, prompt.voicing)) {
      this.judgeTimer = setTimeout(() => this.miss(), settings.judgmentDelayMs)
    }
  }

  private correct(at: number): void {
    this.clearTimers()
    this.matchedAt = null
    // Answered off the bass alone, before the chord sounded, is no time.
    this.reactionMs = Math.max(0, at - (this.shownAt ?? at))
    this.hint = null
    this.phase = 'advancing'
    this.advanceTimer = setTimeout(
      () => this.host.onAdvance(),
      this.host.settings().autoAdvanceMs,
    )
    this.emit()
  }

  private miss(): void {
    if (!this.prompt) return
    // Past the reveal the name is on screen, so a wrong chord is a slip.
    if (!earNameShown(this.phase, this.missCount)) {
      const mixUp = mixUpOf(this.held, this.prompt)
      if (mixUp !== null) this.host.onMixUp?.(mixUp)
    }
    this.missCount += 1
    this.hint = earHint(
      this.missCount,
      this.held,
      this.prompt,
      this.host.settings(),
    )
    this.phase = 'missed'
    this.emit()
  }

  private sound(bassFirst: boolean): void {
    if (!this.prompt) return
    const lead = bassFirst ? EAR_BASS_MS : 0
    this.shownAt ??= this.host.now() + lead
    this.host.onSound?.({ notes: this.prompt.example, bassFirst })
    this.repeatAfter(lead + EAR_REPEAT_MS)
  }

  private repeatAfter(ms: number): void {
    if (this.repeats >= EAR_MAX_REPEATS) return
    this.repeatTimer = setTimeout(() => {
      this.repeats += 1
      this.sound(true)
    }, ms)
  }

  private reset(): void {
    this.clearTimers()
    this.shownAt = null
    this.reactionMs = null
    this.missCount = 0
    this.hint = null
    this.matchedAt = null
    this.repeats = 0
  }

  private clearTimers(): void {
    for (const timer of [
      this.judgeTimer,
      this.repeatTimer,
      this.advanceTimer,
    ]) {
      if (timer !== null) clearTimeout(timer)
    }
    this.judgeTimer = null
    this.repeatTimer = null
    this.advanceTimer = null
  }

  private emit(): void {
    this.host.onState(this.state)
  }
}
