import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import type {
  MidiDeviceInfo,
  MidiEvent,
  MidiSource,
  MidiSupport,
} from '../midi'
import { appStorage } from '../storage'

// Remembers the last used device (PIANO.md §6.1). Device ids can be
// unstable across sessions on some OSes, so matching falls back to the
// device name. Persisted in the versioned schema (§8) — the Phase 2 plain
// key migrates on first load.
export interface DeviceMemory {
  load(): MidiDeviceInfo | null
  save(device: MidiDeviceInfo): void
}

export const persistedDeviceMemory: DeviceMemory = {
  load: () => appStorage.state.lastMidiDevice,
  save: (device) =>
    appStorage.update((state) => ({
      ...state,
      lastMidiDevice: { id: device.id, name: device.name },
    })),
}

export interface MidiStoreState {
  support: 'pending' | MidiSupport
  devices: MidiDeviceInfo[]
  // null while no device is connected — the practice view is replaced by a
  // blocking "connect a keyboard" screen (PIANO.md §6.1).
  activeDeviceId: string | null
  heldNotes: ReadonlySet<number>
  // When the last key moved, on performance.now()'s clock.
  heldAt: number
  initialize(source: MidiSource): Promise<void>
  selectDevice(id: string): void
}

// Some drivers stamp their messages with nothing, or with a clock of their own.
const OLDEST_STAMP_MS = 1000

export function keyTime(stamp: number | undefined, now: number): number {
  return stamp !== undefined && stamp <= now && stamp > now - OLDEST_STAMP_MS
    ? stamp
    : now
}

export function createMidiStore(
  memory: DeviceMemory = persistedDeviceMemory,
  now: () => number = () => performance.now(),
) {
  let source: MidiSource | null = null
  let started = false

  return createStore<MidiStoreState>()((set, get) => {
    // Held notes are cleared on any device switch: notes held on another
    // (or unplugged) device must never be judged against a prompt.
    const setActive = (id: string | null, remember: boolean) => {
      source?.setActiveDevice(id)
      if (id !== get().activeDeviceId) {
        set({ activeDeviceId: id, heldNotes: new Set<number>() })
      }
      if (id !== null && remember) {
        const device = get().devices.find((d) => d.id === id)
        if (device) memory.save(device)
      }
    }

    // The player's keyboard is the remembered device, and whatever else is
    // connected only stands in while it is off (§6.1): it isn't remembered,
    // and gives way when the keyboard comes back.
    const reconcileDevices = (devices: MidiDeviceInfo[]) => {
      set({ devices })
      const { activeDeviceId } = get()
      const active = devices.find((d) => d.id === activeDeviceId)
      const remembered = memory.load()
      const own =
        devices.find((d) => d.id === remembered?.id) ??
        devices.find((d) => d.name === remembered?.name)
      const next = own ?? active ?? devices[0] ?? null
      if (next !== null && next === active) return
      setActive(next?.id ?? null, own !== undefined || remembered === null)
    }

    const handleEvent = (event: MidiEvent) => {
      switch (event.kind) {
        case 'devicesChanged':
          reconcileDevices(event.devices)
          break
        case 'noteOn': {
          const held = new Set(get().heldNotes)
          held.add(event.note)
          set({ heldNotes: held, heldAt: keyTime(event.at, now()) })
          break
        }
        case 'noteOff': {
          const held = new Set(get().heldNotes)
          held.delete(event.note)
          set({ heldNotes: held, heldAt: keyTime(event.at, now()) })
          break
        }
      }
    }

    return {
      support: 'pending',
      devices: [],
      activeDeviceId: null,
      heldNotes: new Set<number>(),
      heldAt: 0,

      async initialize(s: MidiSource) {
        if (started) return // React StrictMode mounts effects twice
        started = true
        source = s
        const support = await s.init()
        set({ support })
        if (support !== 'ok') return
        s.subscribe(handleEvent)
        reconcileDevices(s.devices())
      },

      selectDevice(id: string) {
        setActive(id, true)
      },
    }
  })
}

export const midiStore = createMidiStore()

export function useMidi<T>(selector: (state: MidiStoreState) => T): T {
  return useStore(midiStore, selector)
}
