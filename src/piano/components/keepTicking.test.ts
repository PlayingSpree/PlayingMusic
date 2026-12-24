import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser, fakeFiles } from '../../shared/testing'
import type { Click, WrittenPiece } from '../practice/pieces'
import { written } from '../practice/pieces/testing'
import { PiecesStorage } from '../storage'
import { createPiecesStore } from '../store/piecesStore'
import { keepTicking, TICK_MS } from './keepTicking'

// Frames come only when the test paints one.
let frame: FrameRequestCallback | null = null
const paint = () => {
  const run = frame
  frame = null
  run?.(performance.now())
}
const page = { hidden: false }

beforeEach(() => {
  vi.useFakeTimers()
  frame = null
  page.hidden = false
  vi.stubGlobal('document', page)
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    frame = run
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    frame = null
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('keepTicking', () => {
  it('ticks on every frame, and on the timer while none come', () => {
    const tick = vi.fn()
    const stop = keepTicking(tick)
    paint()
    paint()
    expect(tick).toHaveBeenCalledTimes(2)
    tick.mockClear()
    vi.advanceTimersByTime(TICK_MS * 10)
    expect(tick).toHaveBeenCalledTimes(10)
    stop()
    vi.advanceTimersByTime(TICK_MS * 10)
    paint()
    expect(tick).toHaveBeenCalledTimes(10)
  })

  it('stops while the page is hidden', () => {
    const tick = vi.fn()
    const stop = keepTicking(tick)
    page.hidden = true
    vi.advanceTimersByTime(TICK_MS * 10)
    expect(tick).not.toHaveBeenCalled()
    stop()
  })
})

const LAG = 180
const PIECE: WrittenPiece = {
  // Quarters at 240 a minute: a click every 250 ms.
  notes: Array.from({ length: 16 }, (_, i) =>
    written({ at: i / 4, bar: Math.floor(i / 4), midi: 60 + (i % 4) }),
  ),
  bars: [0, 1, 2, 3].map((at) => ({
    at,
    tempo: 240,
    fifths: 0,
    length: 1,
    meter: { beats: 4, unit: 4 },
  })),
  parts: [{ name: 'Piano', staves: 1 }],
}

describe('a pause in painting while a piece plays in time', () => {
  it('keeps every click of the bar', async () => {
    const now = () => performance.now()
    const clicks: { kind: Click; at: number }[] = []
    const store = createPiecesStore({
      saved: new PiecesStorage(fakeBrowser().open()),
      files: fakeFiles(),
      play: () => {},
      silence: () => {},
      whenAudible: (start) => start(),
      hasKeyboard: () => true,
      now,
      beat: {
        clock: () => ({
          now,
          soonest: () => now() + LAG,
          runs: () => true,
          sounds: true,
        }),
        click: (kind, at) => clicks.push({ kind, at }),
        play: () => {},
        cancel: () => {},
      },
    })
    const s = () => store.getState()
    const id = (await s().add('Tune', new TextEncoder().encode('<x/>'), PIECE))!
    await s().openPiece(id)
    s().drawn(PIECE)
    s().pickPace('time')
    s().pickSpeed(100)
    s().onHeldChange(new Set([100]))
    s().onHeldChange(new Set())
    const stop = keepTicking(() => s().tick())
    const zero = clicks[0]!.at + 1000 // one bar counted in
    const frames = (until: number) => {
      while (now() < until) {
        vi.advanceTimersByTime(16)
        paint()
      }
    }
    frames(zero + 1000)
    // The page doesn't paint for 0.7 s (a busy page, a window covered), then does.
    vi.advanceTimersByTime(700)
    frames(zero + 3000)
    stop()
    const inPiece = clicks.filter(({ at }) => at >= zero && at < zero + 3000)
    expect(s().open?.session?.clock?.phase).toBe('playing')
    // 12 beats in three bars, the ones due in the pause among them.
    expect(inPiece).toHaveLength(12)
  })
})
