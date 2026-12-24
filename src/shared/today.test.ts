import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DAY_CHECK_MS, todayKey, watchToday } from './today'

const page = new EventTarget()

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 23, 23, 59, 30))
  vi.stubGlobal('document', page)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function watching() {
  const seen: string[] = [todayKey()]
  const stop = watchToday(() => {
    if (todayKey() !== seen.at(-1)) seen.push(todayKey())
  })
  return { seen, stop }
}

it('sees midnight pass while the screen is up', () => {
  const { seen, stop } = watching()
  vi.advanceTimersByTime(DAY_CHECK_MS)
  expect(seen).toEqual(['2026-12-23', '2026-12-24'])
  stop()
  vi.advanceTimersByTime(24 * 3_600_000)
  expect(seen).toHaveLength(2)
})

it('sees the new day at once when the app is resumed', () => {
  const { seen, stop } = watching()
  // Asleep: no timer ran.
  vi.setSystemTime(new Date(2026, 11, 25, 8))
  page.dispatchEvent(new Event('visibilitychange'))
  expect(seen).toEqual(['2026-12-23', '2026-12-25'])
  stop()
})
