import { describe, expect, it } from 'vitest'
import { emptySongsByEar, type SongsByEar } from '../practice'
import { exportBackupJson, parseBackup } from './backup'
import { migrateState } from './migrate'
import { defaultState } from './schema'
import { sanitizeSongsByEar } from './songsByEar'

const played: SongsByEar = {
  step: 3,
  key: 7,
  recent: [0, 2],
  heard: { ii: ['missed', 'first-try'], '♭VI': ['first-try'] },
}

describe('songs by ear, saved', () => {
  it('come back from a save and from a backup', () => {
    const counts = {
      prompts: 8,
      firstTrySuccesses: 6,
      timedPrompts: 0,
      timeToCorrectMs: 0,
    }
    const state = {
      ...defaultState(),
      songsByEar: played,
      dailyRecords: {
        '2026-12-23': {
          date: '2026-12-23',
          activeMinutes: 3,
          prompts: 0,
          firstTrySuccesses: 0,
          timedPrompts: 0,
          timeToCorrectMs: 0,
          songsByEar: counts,
        },
      },
    }
    expect(migrateState(JSON.parse(JSON.stringify(state)))).toEqual(state)
    const backup = parseBackup(exportBackupJson(state, new Date()))
    expect(backup.ok && backup.state).toEqual(state)
  })

  it('are none played in a save from before them', () => {
    const { songsByEar: _, ...before } = defaultState()
    for (const version of [1, 2]) {
      expect(migrateState({ ...before, version }).songsByEar).toEqual(
        emptySongsByEar(),
      )
    }
  })

  it('lose only what is garbled', () => {
    for (const junk of [undefined, null, 'x', []]) {
      expect(sanitizeSongsByEar(junk)).toEqual(emptySongsByEar())
    }
    expect(
      sanitizeSongsByEar({
        step: 99,
        key: 7,
        recent: [1, 'x', -1, 2],
        heard: { I: ['first-try', 'maybe'], V: 'x', vi: [] },
      }),
    ).toEqual({ step: 0, key: 7, recent: [1, 2], heard: { I: ['first-try'] } })
  })
})
