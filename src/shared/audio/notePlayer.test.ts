import { describe, expect, it, vi } from 'vitest'
import { frequencyOf, NotePlayer } from './notePlayer'
import { FakeAudioContext, sharedOn } from './fakeAudio'
import { SharedAudioContext } from './context'

function playerOn(ctx: FakeAudioContext): NotePlayer {
  return new NotePlayer(sharedOn(ctx))
}

describe('frequencyOf', () => {
  it('is 440 Hz at A4 and doubles per octave', () => {
    expect(frequencyOf(69)).toBeCloseTo(440)
    expect(frequencyOf(57)).toBeCloseTo(220)
    expect(frequencyOf(60)).toBeCloseTo(261.63)
  })
})

describe('NotePlayer', () => {
  it('plays each note as 3 harmonics at the fundamental, 2× and 3×', () => {
    const ctx = new FakeAudioContext()
    playerOn(ctx).play([{ midi: 69, atMs: 0, durationMs: 500 }])
    const freqs = ctx.oscillators
      .map((o) => o.frequency.value)
      .sort((a, b) => a - b)
    expect(freqs).toHaveLength(3)
    expect(freqs[0]).toBeCloseTo(440)
    expect(freqs[1]).toBeCloseTo(880)
    expect(freqs[2]).toBeCloseTo(1320)
  })

  it('schedules every note of a cue at once, at its offset', () => {
    const ctx = new FakeAudioContext()
    playerOn(ctx).play([
      { midi: 60, atMs: 0, durationMs: 500 },
      { midi: 62, atMs: 600, durationMs: 500 },
    ])
    const starts = ctx.oscillators.map((o) => o.startedAt[0]!)
    const first = starts[0]!
    expect(first).toBeGreaterThan(ctx.currentTime)
    expect(first).toBeLessThan(ctx.currentTime + 0.1)
    expect(starts.slice(0, 3).every((t) => t === first)).toBe(true)
    expect(starts.slice(3).every((t) => t === first + 0.6)).toBe(true)
  })

  it('hands a long piece over in turns, on time, until it is cut', () => {
    vi.useFakeTimers()
    const ctx = new FakeAudioContext()
    const player = playerOn(ctx)
    const run = (seconds: number) => {
      for (let i = 0; i < seconds; i++) {
        ctx.currentTime += 1
        vi.advanceTimersByTime(1000)
      }
    }
    const base = ctx.currentTime
    const notes = Array.from({ length: 60 }, (_, i) => ({
      midi: 60,
      atMs: i * 1000,
      durationMs: 500,
    }))
    player.play(notes)
    const struck = () => ctx.oscillators.length / 3
    expect(struck()).toBeLessThan(25)
    run(30)
    expect(struck()).toBeGreaterThan(30)
    expect(struck()).toBeLessThan(60)
    const starts = ctx.oscillators.map((o) => o.startedAt[0]! - base)
    starts.forEach((at, i) =>
      expect(at).toBeCloseTo(starts[0]! + Math.floor(i / 3)),
    )
    const before = struck()
    player.silence()
    run(40)
    expect(struck()).toBe(before)
    vi.useRealTimers()
  })

  it('attacks, then releases at the end of its duration', () => {
    const ctx = new FakeAudioContext()
    playerOn(ctx).play([{ midi: 60, atMs: 0, durationMs: 1000 }])
    const start = ctx.oscillators[0]!.startedAt[0]!
    const envelope = ctx.gains.find((g) => g.gain.last('linear'))!
    expect(envelope.gain.last('linear')?.at).toBeGreaterThan(start)
    expect(envelope.gain.last('target')).toMatchObject({
      value: 0,
      at: start + 1,
    })
    for (const osc of ctx.oscillators) {
      expect(osc.stoppedAt[0]).toBeGreaterThan(start + 1)
    }
  })

  it('silence cuts sounding and still-scheduled notes alike', () => {
    const ctx = new FakeAudioContext()
    const player = playerOn(ctx)
    player.play([
      { midi: 60, atMs: 0, durationMs: 1000 },
      { midi: 64, atMs: 5000, durationMs: 1000 },
    ])
    ctx.currentTime += 0.5
    player.silence()
    for (const osc of ctx.oscillators) {
      const stop = osc.stoppedAt.at(-1)!
      expect(stop).toBeLessThan(ctx.currentTime + 0.5)
    }
    // The later note is stopped before it starts, so it never sounds.
    const late = ctx.oscillators[3]!
    expect(late.stoppedAt.at(-1)!).toBeLessThan(late.startedAt[0]!)
  })

  it('silence cuts every note at once while the context is interrupted', () => {
    // iOS can interrupt the context before the page hears it's hidden; its
    // clock then stands still, and resumes where it stopped.
    const ctx = new FakeAudioContext()
    const player = playerOn(ctx)
    player.play([
      { midi: 60, atMs: 0, durationMs: 900 },
      { midi: 64, atMs: 1600, durationMs: 900 },
      { midi: 67, atMs: 2500, durationMs: 1500 },
    ])
    ctx.currentTime += 0.5
    ctx.state = 'interrupted' as AudioContextState
    player.silence()
    for (const osc of ctx.oscillators) {
      expect(osc.stoppedAt.at(-1)).toBe(ctx.currentTime)
    }
    // Nothing is left to cut again once it runs.
    ctx.unlock()
    player.silence()
    expect(ctx.oscillators.every((o) => o.stoppedAt.length === 2)).toBe(true)
  })

  it('silence creates no context when none exists yet', () => {
    let created = 0
    const player = new NotePlayer(
      new SharedAudioContext(() => {
        created += 1
        return new FakeAudioContext() as unknown as AudioContext
      }),
    )
    player.silence()
    player.dropWaiting()
    expect(created).toBe(0)
  })

  it('dropWaiting takes back only what hasn’t started', () => {
    const ctx = new FakeAudioContext()
    const player = playerOn(ctx)
    player.play([
      { midi: 60, atMs: 0, durationMs: 4000 },
      { midi: 64, atMs: 1000, durationMs: 1000 },
      { midi: 67, atMs: 60_000, durationMs: 1000 },
    ])
    ctx.currentTime += 0.5
    player.dropWaiting()
    const [ringing, waiting] = [ctx.oscillators[0]!, ctx.oscillators[3]!]
    expect(ringing.stoppedAt).toHaveLength(1)
    expect(waiting.stoppedAt.at(-1)!).toBeLessThan(waiting.startedAt[0]!)
    expect(ctx.oscillators).toHaveLength(6)
    // What rings on is still there to be cut.
    player.silence()
    expect(ringing.stoppedAt).toHaveLength(2)
  })

  it('silence fades each note to 0 without rescheduling its envelope', () => {
    const ctx = new FakeAudioContext()
    const player = playerOn(ctx)
    player.play([{ midi: 60, atMs: 0, durationMs: 1000 }])
    ctx.currentTime += 0.5
    player.silence()
    const envelope = ctx.gains.find((g) => g.gain.last('target'))!
    expect(envelope.gain.last('cancel')).toBeUndefined()
    const cut = ctx.gains.find((g) => envelope.outputs.includes(g))!
    // Starting a little ahead, so the fade isn't already rendered past.
    const hold = cut.gain.events[0]!
    expect(hold).toMatchObject({ kind: 'set', value: 1 })
    expect(hold.at).toBeGreaterThan(ctx.currentTime)
    const fade = cut.gain.last('linear')!
    expect(fade.value).toBe(0)
    expect(fade.at).toBeGreaterThan(hold.at)
    for (const osc of ctx.oscillators) {
      expect(osc.stoppedAt.at(-1)).toBeGreaterThanOrEqual(fade.at)
    }
  })

  it('silence leaves notes that already ended alone', () => {
    const ctx = new FakeAudioContext()
    const player = playerOn(ctx)
    player.play([{ midi: 60, atMs: 0, durationMs: 200 }])
    ctx.currentTime += 5
    player.play([{ midi: 62, atMs: 0, durationMs: 200 }])
    player.silence()
    expect(
      ctx.oscillators.slice(0, 3).every((o) => o.stoppedAt.length === 1),
    ).toBe(true)
    expect(
      ctx.oscillators.slice(3).every((o) => o.stoppedAt.length === 2),
    ).toBe(true)
  })

  it('drops notes while the context is suspended, but asks it to resume', () => {
    const ctx = new FakeAudioContext()
    ctx.state = 'suspended'
    playerOn(ctx).play([{ midi: 60, atMs: 0, durationMs: 500 }])
    expect(ctx.oscillators).toHaveLength(0)
    expect(ctx.resumeCalls).toBe(1)
  })

  it('creates the master gain once and sets it from the note volume', () => {
    const ctx = new FakeAudioContext()
    const player = playerOn(ctx)
    player.play([{ midi: 60, atMs: 0, durationMs: 500 }])
    player.play([{ midi: 64, atMs: 0, durationMs: 500 }])
    const masters = ctx.gains.filter((g) => g.outputs.includes(ctx.destination))
    expect(masters).toHaveLength(1)
    const loud = masters[0]!.gain.value
    player.setVolume(0.5)
    expect(masters[0]!.gain.value).toBeLessThan(loud)
    player.setVolume(0)
    expect(masters[0]!.gain.value).toBe(0)
  })

  it('applies a volume set before the first note', () => {
    const ctx = new FakeAudioContext()
    const player = playerOn(ctx)
    player.setVolume(0)
    player.play([{ midi: 60, atMs: 0, durationMs: 500 }])
    const master = ctx.gains.find((g) => g.outputs.includes(ctx.destination))
    expect(master?.gain.value).toBe(0)
  })
})
