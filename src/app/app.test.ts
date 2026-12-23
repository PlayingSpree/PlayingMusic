import { describe, expect, it } from 'vitest'
import {
  AppStorage as PianoStorage,
  defaultState as pianoDefaults,
  exportBackupJson,
} from '../piano/storage'
import {
  AppStorage as MelodiesStorage,
  defaultState as melodiesDefaults,
  exportStateJson,
} from '../melodies/storage'
import type { KeyValueStore } from '../shared/kv'
import { exportAppBackup, parseAppBackup } from './backup'
import { goalDown, goalUp } from './goalSteps'
import { defaultPart } from './part'
import { restoreBackup, restoredGoal } from './restore'

const APP = { goalMinutes: 15, noteVolume: 0.6 }
const NOW = new Date('2026-12-22T09:30:00Z')
const DAY = { '2026-12-20': { date: '2026-12-20', activeMinutes: 12 } }
const piano = {
  ...pianoDefaults(),
  bestComboStreak: 17,
  lastMidiDevice: { id: 'there', name: 'Studio piano' },
}
const melodies = { ...melodiesDefaults(), dailyRecords: DAY }

function memoryKV(accepts: (value: string) => boolean = () => true) {
  const data = new Map<string, string>()
  const kv: KeyValueStore = {
    get: (key) => data.get(key) ?? null,
    set: (key, value) => {
      if (!accepts(value)) return false
      data.set(key, value)
      return true
    },
  }
  return kv
}

function parsed(json: string) {
  const result = parseAppBackup(json)
  if (!result.ok) throw new Error(result.error)
  return result.backup
}

describe('backup', () => {
  it('round-trips the goal and both sides', () => {
    expect(parsed(exportAppBackup(APP, piano, melodies, NOW))).toEqual({
      exportedAt: '2026-12-22T09:30:00.000Z',
      goalMinutes: 15,
      noteVolume: 0.6,
      previousGoal: null,
      piano,
      melodies,
    })
  })

  it('reads either separate app’s file as that side alone', () => {
    const chord = parsed(exportBackupJson(piano, NOW))
    expect(chord).toMatchObject({ piano, melodies: null, goalMinutes: null })
    const ear = parsed(exportStateJson(melodies))
    expect(ear).toMatchObject({ piano: null, melodies, goalMinutes: null })
  })

  it('finds the note volume an older Melodies backup kept', () => {
    const older = JSON.parse(exportStateJson(melodies)) as { settings: object }
    older.settings = { ...older.settings, noteVolume: 0.3 }
    expect(parsed(JSON.stringify(older)).noteVolume).toBe(0.3)
    const file = JSON.parse(exportAppBackup(APP, piano, melodies, NOW)) as {
      noteVolume?: number
    }
    expect(
      parsed(JSON.stringify({ ...file, melodies: older })).noteVolume,
    ).toBe(0.6)
    delete file.noteVolume
    expect(
      parsed(JSON.stringify({ ...file, melodies: older })).noteVolume,
    ).toBe(0.3)
    // One that holds none leaves this browser's alone.
    expect(parsed(exportStateJson(melodies)).noteVolume).toBeNull()
  })

  it('refuses junk, other files, a newer version and half a file', () => {
    const file = JSON.parse(
      exportAppBackup(APP, piano, melodies, NOW),
    ) as object
    for (const json of [
      '{nope',
      'null',
      '[]',
      '{"kind":"playingchord-library","version":2}',
      JSON.stringify({ ...file, version: 2 }),
      JSON.stringify({ ...file, melodies: undefined }),
      JSON.stringify({ ...file, piano: { kind: 'playingchord-backup' } }),
    ]) {
      expect(parseAppBackup(json).ok, json.slice(0, 60)).toBe(false)
    }
  })
})

describe('restoreBackup', () => {
  it('replaces both sides and the goal, keeping this machine’s keyboard', () => {
    const p = new PianoStorage(memoryKV())
    const m = new MelodiesStorage(memoryKV())
    const goals: number[] = []
    const backup = parsed(exportAppBackup(APP, piano, melodies, NOW))
    const volumes: number[] = []
    expect(
      restoreBackup(
        backup,
        p,
        m,
        (goal) => goals.push(goal),
        10,
        (volume) => volumes.push(volume),
      ),
    ).toBe(true)
    expect(volumes).toEqual([0.6])
    expect(p.state).toEqual({ ...piano, lastMidiDevice: null })
    expect(m.state).toEqual(melodies)
    expect(goals).toEqual([15])
  })

  it('leaves the side and goal a file doesn’t hold', () => {
    const p = new PianoStorage(memoryKV())
    p.replace(piano)
    const m = new MelodiesStorage(memoryKV())
    const goals: number[] = []
    restoreBackup(parsed(exportStateJson(melodies)), p, m, (g) => goals.push(g))
    expect(p.state).toEqual(piano)
    expect(m.state).toEqual(melodies)
    expect(goals).toEqual([])
  })

  it('takes a separate app’s goal along, so its streak survives', () => {
    const file = (goalMinutes: number, dailyRecords: object = DAY) => {
      const state = JSON.parse(exportStateJson(melodies)) as {
        settings: object
      }
      return parsed(
        JSON.stringify({
          ...state,
          settings: { ...state.settings, goalMinutes },
          dailyRecords,
        }),
      )
    }
    const fresh = { piano: pianoDefaults(), melodies: melodiesDefaults() }
    const pianoDay = {
      date: '2026-12-21',
      activeMinutes: 10,
      prompts: 0,
      firstTrySuccesses: 0,
      timedPrompts: 0,
      timeToCorrectMs: 0,
    }
    const played = {
      ...fresh,
      piano: { ...pianoDefaults(), dailyRecords: { '2026-12-21': pianoDay } },
    }
    // Nothing practiced here yet: the file's goal, higher or lower.
    expect(restoredGoal(file(5), 10, fresh)).toBe(5)
    expect(restoredGoal(file(20), 10, fresh)).toBe(20)
    // Practiced on the other side: the lower, as on first launch (§4).
    expect(restoredGoal(file(5), 10, played)).toBe(5)
    expect(restoredGoal(file(20), 10, played)).toBe(10)
    // The app was never practiced in, or its file has no goal.
    expect(restoredGoal(file(5, {}), 10, fresh)).toBe(10)
    expect(restoredGoal(parsed(exportStateJson(melodies)), 10, fresh)).toBe(10)

    const chord = JSON.parse(exportBackupJson(piano, NOW)) as {
      state: { settings: object }
    }
    const chordFile = parsed(
      JSON.stringify({
        ...chord,
        state: {
          ...chord.state,
          settings: { ...chord.state.settings, dailyGoalMinutes: 5 },
          dailyRecords: { '2026-12-21': pianoDay },
        },
      }),
    )
    const goals: number[] = []
    restoreBackup(
      chordFile,
      new PianoStorage(memoryKV()),
      new MelodiesStorage(memoryKV()),
      (goal) => goals.push(goal),
      10,
    )
    expect(goals).toEqual([5])
  })

  it('puts the first side back when the second can’t be saved', () => {
    const p = new PianoStorage(memoryKV())
    const m = new MelodiesStorage(memoryKV((v) => !v.includes('2026-12-20')))
    const goals: number[] = []
    const backup = parsed(exportAppBackup(APP, piano, melodies, NOW))
    expect(restoreBackup(backup, p, m, (goal) => goals.push(goal))).toBe(false)
    expect(p.state).toEqual(pianoDefaults())
    expect(m.state).toEqual(melodiesDefaults())
    expect(goals).toEqual([])
  })
})

describe('defaultPart', () => {
  it('opens on Melodies without MIDI, or when only it was practiced', () => {
    expect(defaultPart(false, DAY, {})).toBe('melodies')
    expect(defaultPart(true, {}, DAY)).toBe('melodies')
    expect(defaultPart(true, DAY, DAY)).toBe('piano')
    expect(defaultPart(true, {}, {})).toBe('piano')
  })
})

describe('goal steps', () => {
  it('goes minute by minute up to 5, then in fives', () => {
    expect([1, 4, 5, 7, 10].map(goalUp)).toEqual([2, 5, 10, 10, 15])
    expect([1, 5, 7, 10, 15].map(goalDown)).toEqual([1, 4, 5, 5, 10])
  })
})
