import {
  chordNumeral,
  pitchClass,
  progressionInKey,
  PROGRESSIONS,
  type PitchClass,
  type Progression,
} from '../theory'
import type { PracticeSettings } from './settings'
import type { SongChord } from './song'

// Real progressions in Song mode (PIANO.md §6.5): which of the shared list Song
// can play, and what one is in a key.

// Song has one chord to a bar and doesn't judge the bass, so a progression that
// needs either stays out.
export const SONG_PROGRESSIONS: readonly Progression[] = PROGRESSIONS.filter(
  ({ bars }) =>
    bars.every((bar) => bar.length === 1 && bar[0]?.bass === undefined),
)

export interface SongInKey {
  progression: Progression
  key: PitchClass
}

// What the settings ask for; null is random chords.
export function songInKey({
  songProgression,
  songKey,
}: Pick<PracticeSettings, 'songProgression' | 'songKey'>): SongInKey | null {
  const progression = SONG_PROGRESSIONS.find((p) => p.id === songProgression)
  return progression === undefined ? null : { progression, key: songKey }
}

export function songChordsInKey({ progression, key }: SongInKey): SongChord[] {
  const numerals = progression.bars.flat().map(chordNumeral)
  return progressionInKey(progression, key)
    .flat()
    .map(({ chord, root }, i) => ({
      degree: null,
      root: chord.root,
      typeId: chord.type.id,
      named: { root, numeral: numerals[i] ?? '' },
    }))
}

// Up a fifth, the order chords unlock in along the circle (§5.1).
export function nextSongKey(key: PitchClass): PitchClass {
  return pitchClass(key + 7)
}
