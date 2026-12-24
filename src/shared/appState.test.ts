import { describe, expect, it } from 'vitest'
import {
  APP_STATE_KEY,
  APP_STATE_VERSION,
  DEFAULT_GOAL_MINUTES,
  DEFAULT_NOTE_VOLUME,
  loadAppState,
  MAX_GOAL_MINUTES,
  MELODIES_STATE_KEY,
  PLAYINGCHORD_KEY,
  PLAYINGMELODIES_KEY,
  sanitizeAppState,
  sanitizeGoalMinutes,
} from './appState'
import { createAppStore } from './appStore'
import type { KeyValueStore } from './kv'
import { fakeBrowser, fieldPaths } from './testing'

function memoryKV(initial: Record<string, unknown> = {}): KeyValueStore & {
  data: Map<string, string>
} {
  const data = new Map(
    Object.entries(initial).map(([key, value]) => [key, JSON.stringify(value)]),
  )
  return {
    data,
    get: (key) => data.get(key) ?? null,
    set: (key, value) => {
      data.set(key, value)
      return true
    },
  }
}

const DAY = { '2026-12-20': { date: '2026-12-20', activeMinutes: 12 } }
const chord = (dailyGoalMinutes: number, dailyRecords: object = DAY) => ({
  version: 2,
  settings: { dailyGoalMinutes },
  dailyRecords,
})
const melodies = (goalMinutes: number, dailyRecords: object = DAY) => ({
  version: 3,
  settings: { goalMinutes },
  dailyRecords,
})

const goalFrom = (initial: Record<string, unknown>) =>
  loadAppState(memoryKV(initial)).goalMinutes

describe('the first launch’s goal', () => {
  it('is the default with nothing to take over', () => {
    expect(goalFrom({})).toBe(DEFAULT_GOAL_MINUTES)
  })

  it('is the one app’s goal when only one was used', () => {
    expect(goalFrom({ [PLAYINGCHORD_KEY]: chord(25) })).toBe(25)
    expect(goalFrom({ [PLAYINGMELODIES_KEY]: melodies(5) })).toBe(5)
  })

  it('is the lower of two, so neither streak gets shorter', () => {
    expect(
      goalFrom({
        [PLAYINGCHORD_KEY]: chord(20),
        [PLAYINGMELODIES_KEY]: melodies(5),
      }),
    ).toBe(5)
  })

  it('ignores an app that was opened but never practiced in', () => {
    expect(
      goalFrom({
        [PLAYINGCHORD_KEY]: chord(20),
        [PLAYINGMELODIES_KEY]: melodies(10, {}),
      }),
    ).toBe(20)
  })

  it('survives junk in the old states', () => {
    expect(
      goalFrom({ [PLAYINGCHORD_KEY]: [1], [PLAYINGMELODIES_KEY]: 'x' }),
    ).toBe(DEFAULT_GOAL_MINUTES)
  })
})

describe('the note volume', () => {
  const volumeFrom = (initial: Record<string, unknown>) =>
    loadAppState(memoryKV(initial)).noteVolume
  const saved = (noteVolume: unknown) => ({ settings: { noteVolume } })

  it('takes over the level Melodies had, until there is a shared one', () => {
    const app = { version: 1, goalMinutes: 10, part: null }
    const kept = { [MELODIES_STATE_KEY]: saved(0.3) }
    expect(volumeFrom({ [APP_STATE_KEY]: app, ...kept })).toBe(0.3)
    expect(
      volumeFrom({ [APP_STATE_KEY]: { ...app, noteVolume: 0.5 }, ...kept }),
    ).toBe(0.5)
  })

  it('takes over the separate app’s on a first launch', () => {
    const old = { [PLAYINGMELODIES_KEY]: saved(0.4) }
    expect(volumeFrom(old)).toBe(0.4)
    expect(volumeFrom({ ...old, [MELODIES_STATE_KEY]: saved(0.3) })).toBe(0.3)
  })

  it('is the default with none, or a garbled one', () => {
    expect(volumeFrom({})).toBe(DEFAULT_NOTE_VOLUME)
    expect(volumeFrom({ [MELODIES_STATE_KEY]: saved(7) })).toBe(
      DEFAULT_NOTE_VOLUME,
    )
  })
})

describe('sanitizing', () => {
  it('rounds and clamps a goal, and refuses a non-number', () => {
    expect(sanitizeGoalMinutes(0)).toBe(1)
    expect(sanitizeGoalMinutes(-3)).toBe(1)
    expect(sanitizeGoalMinutes(12.6)).toBe(13)
    expect(sanitizeGoalMinutes(1e6)).toBe(MAX_GOAL_MINUTES)
    expect(sanitizeGoalMinutes('10')).toBeNull()
    expect(sanitizeGoalMinutes(Number.NaN)).toBeNull()
  })

  it('drops an unknown part', () => {
    expect(sanitizeAppState({ part: 'drums', goalMinutes: 15 })).toEqual({
      version: 1,
      goalMinutes: 15,
      noteVolume: 0.8,
      part: null,
    })
  })
})

describe('appStore', () => {
  it('settles the taken-over goal once', () => {
    const kv = memoryKV({ [PLAYINGCHORD_KEY]: chord(25) })
    createAppStore(kv)
    kv.data.set(PLAYINGCHORD_KEY, JSON.stringify(chord(40)))
    expect(createAppStore(kv).getState().goalMinutes).toBe(25)
  })

  it('saves the goal and the open part, across reloads', () => {
    const kv = memoryKV()
    const store = createAppStore(kv)
    store.getState().setGoalMinutes(20)
    store.getState().setPart('melodies')
    expect(kv.data.has(APP_STATE_KEY)).toBe(true)
    const { goalMinutes, part } = createAppStore(kv).getState()
    expect({ goalMinutes, part }).toEqual({ goalMinutes: 20, part: 'melodies' })
  })

  it('keeps a goal another window set', () => {
    const browser = fakeBrowser()
    const one = createAppStore(browser.open())
    const two = createAppStore(browser.open())
    one.getState().setGoalMinutes(30)
    expect(two.getState().goalMinutes).toBe(30)
    two.getState().setPart('melodies')
    expect(createAppStore(browser.open()).getState()).toMatchObject({
      goalMinutes: 30,
      part: 'melodies',
    })
    // Which part is open is each window's own.
    expect(one.getState().part).toBeNull()
  })

  it('never writes the separate apps’ keys', () => {
    const kv = memoryKV({
      [PLAYINGCHORD_KEY]: chord(25),
      [PLAYINGMELODIES_KEY]: melodies(5),
    })
    const before = [
      kv.data.get(PLAYINGCHORD_KEY),
      kv.data.get(PLAYINGMELODIES_KEY),
    ]
    createAppStore(kv).getState().setGoalMinutes(30)
    expect([
      kv.data.get(PLAYINGCHORD_KEY),
      kv.data.get(PLAYINGMELODIES_KEY),
    ]).toEqual(before)
  })
})

describe('the saved shape', () => {
  // A window still on an older build can tell a newer state only by its
  // version (§4): a field added without moving it is saved back without it.
  it('is recorded with its version', () => {
    const saved = sanitizeAppState({ goalMinutes: 15, noteVolume: 0.6 })
    expect(
      { version: APP_STATE_VERSION, fields: fieldPaths(saved) },
      'the saved shape changed: if a field was added, bump APP_STATE_VERSION and read the older one too, then record the new shape here',
    ).toEqual({
      version: 1,
      fields: ['goalMinutes', 'noteVolume', 'part', 'version'],
    })
  })
})
