import { describe, expect, it } from 'vitest'
import { createAppStore } from '../../shared/appStore'
import { fakeBrowser } from '../../shared/testing'
import { DEFAULT_SETTINGS } from '../practice'
import { createSettingsStore } from './settingsStore'
import { memoryStorage, recordingSound } from './testing'

describe('settingsStore', () => {
  it('starts from the stored settings and hands their volumes to the audio', () => {
    const storage = memoryStorage()
    storage.update((state) => ({
      ...state,
      settings: { ...state.settings, droneVolume: 0.3 },
    }))
    const sound = recordingSound()
    const app = createAppStore(fakeBrowser().open())
    const store = createSettingsStore({ storage, sound, app })
    expect(store.getState().settings.droneVolume).toBe(0.3)
    expect(sound.calls).toEqual([['setVolumes', { drone: 0.3, note: 0.8 }]])
  })

  it('follows the app’s note volume live', () => {
    const sound = recordingSound()
    const app = createAppStore(fakeBrowser().open())
    createSettingsStore({ storage: memoryStorage(), sound, app })
    app.getState().setNoteVolume(0.25)
    expect(sound.calls.at(-1)).toEqual([
      'setVolumes',
      { drone: DEFAULT_SETTINGS.droneVolume, note: 0.25 },
    ])
  })

  it('applies a partial update, persists it, and sets the volumes live', () => {
    const storage = memoryStorage()
    const sound = recordingSound()
    const store = createSettingsStore({ storage, sound })
    store.getState().update({ droneVolume: 0.4, register: 2 })
    const expected = { ...DEFAULT_SETTINGS, droneVolume: 0.4, register: 2 }
    expect(store.getState().settings).toEqual(expected)
    expect(storage.state.settings).toEqual(expected)
    expect(sound.calls.at(-1)).toMatchObject(['setVolumes', { drone: 0.4 }])
  })

  it('sanitizes what it is given', () => {
    const store = createSettingsStore({
      storage: memoryStorage(),
      sound: recordingSound(),
    })
    store.getState().update({ droneVolume: 7, alternateEvery: -3 })
    const { droneVolume, alternateEvery } = store.getState().settings
    expect(droneVolume).toBeLessThanOrEqual(1)
    expect(alternateEvery).toBeGreaterThanOrEqual(1)
  })
})
