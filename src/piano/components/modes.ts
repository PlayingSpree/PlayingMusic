import type { SessionMode } from '../practice'

// The session modes as the UI names them (PIANO.md §7): Home's
// selector, the session sheet's segmented row and the Stage's session label
// all read from here, so a mode is called the same thing wherever it appears.
export const MODE_LABELS: Record<SessionMode, string> = {
  learn: '🎓 Learn',
  daily: '☀ Easy start',
  free: '▶ Free',
  song: '♪ Song',
  ear: '👂 Ear',
  songsByEar: '🎧 Songs by ear',
  smooth: '≈ Smooth',
}

// The modes beside the selected preset, in selector order — Home's
// Continue card and the session sheet. Daily isn't one: it draws on every
// preset (§5.3), and only the routine opens it (§6.13).
export const PRESET_MODE_ORDER: readonly SessionMode[] = [
  'learn',
  'free',
  'song',
  'ear',
  'songsByEar',
  'smooth',
]

export const START_LABEL: Record<SessionMode, string> = {
  learn: 'Start learning ▶',
  daily: 'Start practicing ▶',
  free: 'Start practicing ▶',
  song: 'Start song ▶',
  ear: 'Start listening ▶',
  songsByEar: 'Start listening ▶',
  smooth: 'Start smooth changes ▶',
}
