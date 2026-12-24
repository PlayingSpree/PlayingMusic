// A keyboard plugged in through Web MIDI, for the production build, which has
// no `?midi=sim`. It stands in for `navigator.requestMIDIAccess` before the app
// loads, so the app's own WebMidiSource reads it like a real keyboard.

import type { Page } from '@playwright/test'

declare global {
  interface Window {
    __smokeMidi: {
      noteOn(note: number, velocity: number): void
      noteOff(note: number): void
    }
  }
}

// Runs in the page, so it can use nothing from this file's scope.
function installFakeMidi(): void {
  type Handler =
    ((event: { data: Uint8Array; timeStamp: number }) => void) | null
  const input = {
    id: 'smoke-keyboard',
    name: 'Smoke test keyboard',
    type: 'input',
    state: 'connected',
    connection: 'open',
    onmidimessage: null as Handler,
  }
  const access = {
    inputs: new Map([[input.id, input]]),
    outputs: new Map(),
    sysexEnabled: false,
    onstatechange: null,
  }
  Object.defineProperty(Navigator.prototype, 'requestMIDIAccess', {
    configurable: true,
    value: () => Promise.resolve(access),
  })
  const send = (bytes: number[]) =>
    input.onmidimessage?.({
      data: new Uint8Array(bytes),
      timeStamp: performance.now(),
    })
  window.__smokeMidi = {
    noteOn: (note, velocity) => send([0x90, note, velocity]),
    noteOff: (note) => send([0x80, note, 0]),
  }
}

export async function plugInKeyboard(page: Page): Promise<void> {
  await page.addInitScript(installFakeMidi)
}

// Presses the notes together, holds them a moment, lets go.
export async function play(
  page: Page,
  notes: number[],
  holdMs = 150,
): Promise<void> {
  await page.evaluate((ns) => {
    for (const n of ns) window.__smokeMidi.noteOn(n, 80)
  }, notes)
  await page.waitForTimeout(holdMs)
  await page.evaluate((ns) => {
    for (const n of ns) window.__smokeMidi.noteOff(n)
  }, notes)
}
