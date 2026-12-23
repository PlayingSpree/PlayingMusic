import { describe, expect, it } from 'vitest'
import { FakeAudioContext, sharedOn } from '../../shared/audio/fakeAudio'
import { PlayClock } from './playClock'

// A device whose sound comes out `lag` ms after it is made, and whose clock only
// moves a buffer at a time.
class Device extends FakeAudioContext {
  outputLatency = 0
  baseLatency = 0
  stamps = true
  lag: number
  private started = 1000

  constructor(lag: number) {
    super()
    this.lag = lag
  }

  stopFor(ms: number) {
    this.started += ms
  }

  runTo(perf: number) {
    const buffer = 10
    this.currentTime =
      (Math.floor((perf - this.started) / buffer) * buffer) / 1000
    this.perf = perf
  }

  private perf = 0

  getOutputTimestamp() {
    return this.stamps
      ? {
          contextTime: (this.perf - this.started - this.lag) / 1000,
          performanceTime: this.perf,
        }
      : { contextTime: 0, performanceTime: 0 }
  }
}

function setup(lag: number, change: (device: Device) => void = () => {}) {
  const device = new Device(lag)
  change(device)
  let perf = 1000
  const clock = new PlayClock(sharedOn(device), () => perf)
  // The screen draws every 16 ms, or not at all until `awake`.
  const runTo = (to: number, awake = 0) => {
    perf = Math.max(perf, awake)
    for (; perf <= to; perf += 16) {
      device.runTo(perf)
      clock.sync()
    }
    perf = Math.max(to, awake)
    device.runTo(perf)
  }
  return { device, clock, runTo, perf: () => perf }
}

describe('the clock music runs on', () => {
  it.each([0, 30, 250])(
    'hears a sound when it comes out, %i ms late',
    (lag) => {
      const { clock, runTo, perf } = setup(lag)
      runTo(3000)
      // A sound given to the device for now + 1 s is heard at that moment, by
      // the performance clock too.
      const moment = clock.now() + 1000
      const madeAt = (clock.toContext(moment) ?? 0) * 1000 + 1000
      expect(madeAt + lag).toBeCloseTo(perf() + 1000, 0)
      expect(clock.at(perf() + 1000)).toBeCloseTo(moment, 6)
    },
  )

  it('knows how far ahead the device already is', () => {
    const { clock, runTo } = setup(250)
    runTo(3000)
    expect(clock.made() - clock.now()).toBeGreaterThan(235)
    expect(clock.made() - clock.now()).toBeLessThanOrEqual(250)
  })

  it('falls back on the lag the device reports', () => {
    const { clock, runTo } = setup(0, (device) => {
      device.stamps = false
      device.outputLatency = 0.08
    })
    runTo(3000)
    const lag = clock.made() - clock.now()
    expect(Math.abs(lag - 80)).toBeLessThan(10)
  })

  it('doesn’t believe a reading that can’t be', () => {
    const { device, clock, runTo } = setup(-5000)
    device.outputLatency = 0.02
    runTo(3000)
    expect(Math.abs(clock.made() - clock.now())).toBeLessThan(40)
  })

  it('runs without sound, and carries on when it comes', () => {
    const { device, clock, runTo } = setup(30, (d) => {
      d.state = 'suspended'
    })
    runTo(2000)
    expect(clock.toContext(clock.now())).toBeNull()
    expect(clock.made()).toBe(clock.now())
    const before = clock.now()
    device.state = 'running'
    runTo(2100)
    expect(clock.now() - before).toBeCloseTo(100, 0)
    expect(clock.toContext(clock.now())).not.toBeNull()
    // Gone again, as after a phone call.
    device.state = 'suspended'
    runTo(2200)
    expect(clock.now() - before).toBeCloseTo(200, 0)
  })

  it('is not thrown by a device that stood still in between', () => {
    const { device, clock, runTo, perf } = setup(30)
    runTo(2000)
    // Nobody asks for five seconds, and the sound was off for all of them.
    const before = clock.now()
    device.stopFor(5000)
    runTo(2000, 7000)
    clock.sync()
    expect(clock.now() - before).toBeCloseTo(5000, 0)
    runTo(7500)
    expect(clock.now() - before).toBeCloseTo(5500, 0)
    const moment = clock.now() + 1000
    const madeAt = (clock.toContext(moment) ?? 0) * 1000 + 6000
    expect(madeAt + 30).toBeCloseTo(perf() + 1000, 0)
  })

  it('never strays from an even beat as the readings jump', () => {
    const { clock, runTo } = setup(30)
    const steps: number[] = []
    let last: number | null = null
    for (let t = 2000; t < 6000; t += 16) {
      runTo(t)
      if (last !== null) steps.push(clock.now() - last)
      last = clock.now()
    }
    expect(Math.max(...steps.map((step) => Math.abs(step - 16)))).toBeLessThan(
      2,
    )
  })
})
