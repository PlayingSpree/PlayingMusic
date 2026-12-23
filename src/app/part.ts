// Which part of Home opens before the player has picked one (DESIGN.md §2).
// Pure.

import type { Part } from '../shared/appState'
import type { PracticeDays } from '../shared/days'

// Chords, Scales, Reading, Course and Pieces can only be played over MIDI, so a
// browser without it (every iPhone) opens on Melodies; so does one where only
// Melodies was ever practiced.
export function defaultPart(
  midi: boolean,
  pianoDays: PracticeDays,
  melodiesDays: PracticeDays,
): Part {
  if (!midi) return 'melodies'
  const practiced = (days: PracticeDays) =>
    Object.values(days).some((day) => day.activeMinutes > 0)
  return practiced(melodiesDays) && !practiced(pianoDays) ? 'melodies' : 'piano'
}
