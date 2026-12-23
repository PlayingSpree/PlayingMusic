import { useMidi } from '../store/midiStore'

// What stands between the player and playing, or null with a keyboard there.
// `title` and `here` are for a browser without MIDI: what needs it, and what
// works all the same.
export function useMissingMidi({
  title,
  here,
}: {
  title: string
  here: string
}): { title: string; body: string } | null {
  const support = useMidi((s) => s.support)
  const hasDevice = useMidi((s) => s.activeDeviceId !== null)
  if (support === 'pending') {
    return { title: 'Starting…', body: 'Requesting MIDI access.' }
  }
  if (support === 'unsupported') {
    return {
      title,
      body: `This browser can’t connect a MIDI keyboard — try Chrome or Edge. ${here}`,
    }
  }
  if (support === 'denied') {
    return {
      title: 'MIDI access denied',
      body: 'Allow MIDI access for this site in your browser, then reload.',
    }
  }
  if (hasDevice) return null
  return {
    title: 'Connect a MIDI keyboard',
    body: 'Plug in a MIDI keyboard to start practicing — it will be picked up automatically, and a session in progress picks up where it left off.',
  }
}
