// Test-only: in-memory stand-ins for the stores' platform dependencies.

import type { Sound } from '../audio'
import { fakeBrowser } from '../../shared/testing'
import { AppStorage } from '../storage'

// A window's storage. Windows given the same browser share their data.
export function memoryStorage(browser = fakeBrowser()): AppStorage {
  return new AppStorage(browser.open())
}

// Records every call as [method, ...args].
export function recordingSound(): Sound & { calls: unknown[][] } {
  const calls: unknown[][] = []
  const record =
    (method: string) =>
    (...args: unknown[]) => {
      calls.push([method, ...args])
    }
  return {
    calls,
    startDrone: record('startDrone'),
    retuneDrone: record('retuneDrone'),
    stopDrone: record('stopDrone'),
    play: record('play'),
    silence: record('silence'),
    setVolumes: record('setVolumes'),
  }
}
