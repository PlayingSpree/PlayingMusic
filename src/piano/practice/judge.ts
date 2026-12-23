import type { RunShape } from '../theory'
import { isEarPrompt } from './ear'
import { EarLifecycle } from './earLifecycle'
import {
  AttemptLifecycle,
  type LifecycleHost,
  type LifecycleState,
} from './lifecycle'
import type { Prompt, ScalePrompt } from './prompts'
import { RunLifecycle } from './runLifecycle'

// A run is judged as a sequence (§6.6), a chord by ear as a whole answer
// (§6.7), everything else — chords and block scales — as a held set (§6.2).
// The choice is the prompt's, never the mode's.
export function isRunPrompt(
  prompt: Prompt,
): prompt is ScalePrompt & { shape: RunShape } {
  return prompt.kind === 'scale' && prompt.shape.kind === 'run'
}

type MachineKind = 'set' | 'run' | 'ear'

// The one attempt machine the host sees: it deals each prompt to the machine
// that judges its kind and passes that machine's state through. Every machine
// sees every held-set change, so whichever takes the next prompt knows what is
// already down; only the active one is heard, so a machine left behind by a
// switch can't speak for the prompt that replaced it.
export class PromptJudge {
  private readonly set: AttemptLifecycle
  private readonly run: RunLifecycle
  private readonly ear: EarLifecycle
  private active: MachineKind = 'set'

  constructor(host: LifecycleHost) {
    const heardWhen = (active: MachineKind): LifecycleHost => ({
      settings: () => host.settings(),
      now: () => host.now(),
      onState: (state) => {
        if (this.active === active) host.onState(state)
      },
      onAdvance: () => {
        if (this.active === active) host.onAdvance()
      },
      revealOnMisses: () => host.revealOnMisses?.() ?? true,
      // Silence is always heard: the machine left behind is the one ringing.
      onSound: (sound) => {
        if (this.active === active || sound === null) host.onSound?.(sound)
      },
      onMixUp: (mixUp) => host.onMixUp?.(mixUp),
      onWrongNotes: (wrong) => {
        if (this.active === active) host.onWrongNotes?.(wrong)
      },
    })
    this.set = new AttemptLifecycle(heardWhen('set'))
    this.run = new RunLifecycle(heardWhen('run'))
    this.ear = new EarLifecycle(heardWhen('ear'))
  }

  get state(): LifecycleState {
    return this[this.active].state
  }

  promptShown(prompt: Prompt): void {
    const next: MachineKind = isRunPrompt(prompt)
      ? 'run'
      : isEarPrompt(prompt)
        ? 'ear'
        : 'set'
    if (next !== this.active) {
      // Switch first, so the outgoing machine's reset goes unheard.
      const outgoing = this[this.active]
      this.active = next
      outgoing.stop()
    }
    if (isRunPrompt(prompt)) this.run.promptShown(prompt)
    else if (isEarPrompt(prompt)) this.ear.promptShown(prompt)
    else this.set.promptShown(prompt)
  }

  heldChange(held: ReadonlySet<number>): void {
    this.set.heldChange(held)
    this.run.heldChange(held)
    this.ear.heldChange(held)
  }

  stop(): void {
    this.set.stop()
    this.run.stop()
    this.ear.stop()
  }
}
