// MIDI wrapper contract (PIANO.md §6.1): the app only ever talks to a
// MidiSource, so real hardware and the simulated dev/test source are
// interchangeable.

export interface MidiDeviceInfo {
  id: string
  name: string
}

export type MidiSupport = 'ok' | 'unsupported' | 'denied'

export type MidiEvent =
  | { kind: 'devicesChanged'; devices: MidiDeviceInfo[] }
  // `at` is when the key moved, on performance.now()'s clock; the event itself
  // comes later when the page is busy. Absent means now.
  | { kind: 'noteOn'; note: number; velocity: number; at?: number }
  | { kind: 'noteOff'; note: number; at?: number }

export interface MidiSource {
  init(): Promise<MidiSupport>
  devices(): MidiDeviceInfo[]
  // Note events are only emitted for the active device.
  setActiveDevice(id: string | null): void
  subscribe(listener: (event: MidiEvent) => void): () => void
}
