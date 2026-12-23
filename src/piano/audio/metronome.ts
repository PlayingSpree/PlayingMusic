// Web Audio metronome click for Song mode (PIANO.md §6.5), and for reading and
// pieces to a beat (§6.8, §6.9): one short tick per beat, beat 1 accented. Fire-and-forget like the chime — a context that
// isn't running yet (autoplay policy still blocking) drops the tick instead
// of queueing a late one; the visual beat pulse carries the tempo meanwhile.
import {
  sharedAudioContext,
  type SharedAudioContext,
} from '../../shared/audio/context'

// A brief high sine blip reads as a classic metronome click; the accent is
// higher and louder so the bar turn is felt without watching the screen.
const ACCENT = { frequency: 1800, peak: 0.2 } as const
const NORMAL = { frequency: 1200, peak: 0.1 } as const
// Between two beats, to count uneven ones by.
const FAINT = { frequency: 1200, peak: 0.035 } as const
const DECAY_SECONDS = 0.06

// Exponential ramps reject zero; this is −80 dB, i.e. silence.
const SILENT = 0.0001

export class Metronome {
  private readonly shared: SharedAudioContext
  private set: { osc: OscillatorNode; at: number }[] = []

  constructor(shared: SharedAudioContext = sharedAudioContext) {
    this.shared = shared
  }

  tick(accented: boolean): void {
    this.click(accented ? ACCENT : NORMAL)
  }

  // Sets one for a moment of the audio clock, in seconds.
  tickAt(kind: 'bar' | 'beat' | 'between', at: number): void {
    this.click({ bar: ACCENT, beat: NORMAL, between: FAINT }[kind], at)
  }

  // Takes back those that haven't sounded yet.
  cancel(): void {
    if (this.set.length === 0) return
    const now = this.shared.running()?.currentTime ?? 0
    for (const { osc, at } of this.set) if (at > now) osc.stop(now)
    this.set = []
  }

  private click(
    { frequency, peak }: { frequency: number; peak: number },
    when?: number,
  ): void {
    const ctx = this.shared.running()
    if (ctx === null) return
    const at = when ?? ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = frequency
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(SILENT, at)
    gain.gain.linearRampToValueAtTime(peak, at + 0.001)
    gain.gain.exponentialRampToValueAtTime(SILENT, at + DECAY_SECONDS)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(at)
    osc.stop(at + DECAY_SECONDS + 0.05)
    this.set = this.set.filter((other) => other.at > ctx.currentTime)
    if (at > ctx.currentTime) this.set.push({ osc, at })
  }
}

// The app-wide instance; tests construct their own with a fake context.
export const metronome = new Metronome()
