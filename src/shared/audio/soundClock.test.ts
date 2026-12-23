import { describe, expect, it } from 'vitest'
import { SharedAudioContext } from './context'
import { FakeAudioContext, sharedOn } from './fakeAudio'
import { soundClock } from './soundClock'

const on = (more: object, page = () => 5000) => {
  const ctx = Object.assign(new FakeAudioContext(), { currentTime: 3 }, more)
  return { ctx, clock: soundClock(sharedOn(ctx), page) }
}

describe('soundClock', () => {
  it('tells the time of what comes out of the speaker', () => {
    const { clock } = on({
      getOutputTimestamp: () => ({ contextTime: 2.8, performanceTime: 4990 }),
    })
    expect(clock.now()).toBeCloseTo(2810)
    expect(clock.soonest()).toBeGreaterThan(3000)
  })

  it('goes by the lag where that can’t be right', () => {
    const zero = { getOutputTimestamp: () => ({ contextTime: 0 }) }
    expect(on({ ...zero, outputLatency: 0.2 }).clock.now()).toBeCloseTo(2800)
    const ahead = {
      getOutputTimestamp: () => ({ contextTime: 3, performanceTime: 4000 }),
    }
    expect(on({ ...ahead, baseLatency: 0.01 }).clock.now()).toBeCloseTo(2990)
    expect(on({}).clock.now()).toBeCloseTo(3000)
  })

  it('knows when the sound has stopped', () => {
    const { ctx, clock } = on({})
    expect(clock.runs()).toBe(true)
    ctx.state = 'suspended'
    expect(clock.runs()).toBe(false)
  })

  it('is the page’s clock without any sound', () => {
    const clock = soundClock(new SharedAudioContext(() => null), () => 1234)
    expect([clock.now(), clock.soonest()]).toEqual([1234, 1234])
    expect(clock.runs()).toBe(true)
  })
})
