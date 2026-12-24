// The day it is, for a screen that stays up past midnight: a home-screen app is
// resumed where it was, not opened again.

import { useSyncExternalStore } from 'react'
import { localDateKey } from './days'

export const todayKey = (): string => localDateKey(new Date())

export const DAY_CHECK_MS = 60_000

// Calls back whenever the day may be another, until the function it gives back
// is called.
export function watchToday(check: () => void): () => void {
  // A page in the background may have had its timers stopped.
  document.addEventListener('visibilitychange', check)
  const timer = setInterval(check, DAY_CHECK_MS)
  return () => {
    document.removeEventListener('visibilitychange', check)
    clearInterval(timer)
  }
}

export const useToday = (): string => useSyncExternalStore(watchToday, todayKey)
