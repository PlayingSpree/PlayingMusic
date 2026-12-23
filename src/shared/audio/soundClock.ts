// The time of what is heard (DESIGN.md §5). To judge playing against a beat, the
// click and the key have to be on one clock: a click is set on the audio clock
// and comes out of the speaker a little later, by a fraction of a second with a
// Bluetooth one. So the time here is that of the sound coming out now.
//
// Where there is no sound it is the page's own clock, and the beat is only seen.

import { sharedAudioContext, type SharedAudioContext } from './context'

export interface SoundClock {
  now(): number // ms
  // The earliest a sound can still be set for.
  soonest(): number
  // False once the sound has stopped under it, as in a phone call.
  runs(): boolean
  sounds: boolean // false for the page's own clock
}

// A sound set for this soon after the call isn't clipped.
const LEAD_MS = 30
// More than any output lags; past it the browser's figures can't be right.
const MOST_LAG_MS = 1000

export function soundClock(
  shared: SharedAudioContext = sharedAudioContext,
  pageNow: () => number = () => performance.now(),
): SoundClock {
  const ctx = shared.running()
  if (ctx === null) {
    return { now: pageNow, soonest: pageNow, runs: () => true, sounds: false }
  }
  const set = () => ctx.currentTime * 1000
  return {
    now: () => {
      const heard = ctx.getOutputTimestamp?.()
      if (heard?.contextTime && heard.performanceTime) {
        const at =
          heard.contextTime * 1000 + (pageNow() - heard.performanceTime)
        if (at <= set() && at > set() - MOST_LAG_MS) return at
      }
      return set() - (ctx.outputLatency || ctx.baseLatency || 0) * 1000
    },
    soonest: () => set() + LEAD_MS,
    runs: () => ctx.state === 'running',
    sounds: true,
  }
}
