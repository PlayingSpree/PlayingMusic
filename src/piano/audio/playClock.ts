// One clock for the music the app plays and the keys pressed to it (PIANO.md
// §6.11). It runs in milliseconds on the audio context's own time, so sounds
// scheduled by it stay evenly spaced, and `at` turns a key's time into the
// moment that was coming out of the speakers just then: sound leaves some tens of
// milliseconds after it is made, a few hundred over Bluetooth, and a player who
// follows it by ear would else always be late.

import {
  sharedAudioContext,
  type SharedAudioContext,
} from '../../shared/audio/context'

// How many readings the lag is taken from. They jump about by a buffer's length,
// so it is their middle one.
const SAMPLES = 15
// A device that claims to be further behind than this, or ahead by more than its
// readings are rough, is not to be believed.
const MAX_LAG_MS = 1000
const ROUGH_MS = 50
// A reading this far from the rest is no jitter: the device's time stood still
// for a while, or the sound moved to another device.
const JUMP_MS = 200

export class PlayClock {
  private readonly shared: SharedAudioContext
  private readonly time: () => number
  // This clock less performance.now(), for what is heard.
  private offset = 0
  // This clock less the context's time; null while there is no sound, when
  // performance.now() alone carries it on without a jump.
  private shift: number | null = null
  private samples: number[] = []

  constructor(
    shared: SharedAudioContext = sharedAudioContext,
    time: () => number = () => performance.now(),
  ) {
    this.shared = shared
    this.time = time
  }

  // Reads the audio device again. Called every frame while music runs.
  sync(): void {
    const ctx = this.shared.running()
    if (ctx === null) {
      this.shift = null
      this.samples = []
      return
    }
    const now = this.time()
    const heard = heardAt(ctx, now)
    const jumped =
      this.shift !== null &&
      Math.abs(heard + this.shift - (now + this.offset)) > JUMP_MS
    // This clock goes on as it was, and the device's is lined up with it anew.
    if (jumped) this.samples = []
    if (this.shift === null || jumped) this.shift = now + this.offset - heard
    this.samples = [...this.samples, heard + this.shift - now].slice(-SAMPLES)
    const sorted = [...this.samples].sort((a, b) => a - b)
    this.offset = sorted[Math.floor(sorted.length / 2)] ?? this.offset
  }

  // The moment being heard now.
  now(): number {
    return this.at(this.time())
  }

  // The one heard at a time on performance.now()'s clock.
  at(eventTime: number): number {
    return eventTime + this.offset
  }

  // The latest moment that can't be scheduled any more. Ahead of now by the lag.
  made(): number {
    const ctx = this.shift === null ? null : this.shared.running()
    return ctx === null
      ? this.now()
      : ctx.currentTime * 1000 + (this.shift ?? 0)
  }

  // A moment as the context's own time, in seconds; null without sound.
  toContext(moment: number): number | null {
    return this.shift === null ? null : (moment - this.shift) / 1000
  }
}

// The context time, in ms, that is coming out of the device at `now`.
function heardAt(ctx: AudioContext, now: number): number {
  const made = ctx.currentTime * 1000
  const stamp = ctx.getOutputTimestamp?.()
  if (stamp?.contextTime && stamp.performanceTime) {
    const heard = stamp.contextTime * 1000 + (now - stamp.performanceTime)
    if (heard <= made + ROUGH_MS && heard >= made - MAX_LAG_MS) return heard
  }
  // Safari and Firefox differ in which of these they have.
  const lag = (ctx.outputLatency || ctx.baseLatency || 0) * 1000
  return made - Math.min(lag, MAX_LAG_MS)
}

export const playClock = new PlayClock()
