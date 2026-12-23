import {
  chordNumeral,
  pitchClass,
  progressionInKey,
  PROGRESSIONS,
  type OwnProgression,
  type PitchClass,
  type Progression,
} from '../theory'
import type { PracticeSettings } from './settings'
import type { SongChord } from './song'

// Real progressions in Song mode (PIANO.md §6.5): which of the shared list Song
// can play, the player's own beside them, and what one is in a key.

// Song has one chord to a bar and doesn't judge the bass, so a progression that
// needs either stays out.
export const SONG_PROGRESSIONS: readonly Progression[] = PROGRESSIONS.filter(
  ({ bars }) =>
    bars.every((bar) => bar.length === 1 && bar[0]?.bass === undefined),
)

export const DEFAULT_SONG_PROGRESSION = 'one-five-six-four'

// Tells the player's own from the list's, so the settings can keep an id
// without knowing which ones are saved.
export const OWN_PROGRESSION_PREFIX = 'progression'

export function isOwnProgressionId(id: unknown): id is string {
  return typeof id === 'string' && id.startsWith(`${OWN_PROGRESSION_PREFIX}-`)
}

export interface SongInKey {
  progression: Progression
  key: PitchClass
}

// What the settings ask for; null is random chords. One of the player's own that
// is gone, deleted here or in another window, is the default.
export function songInKey(
  {
    songProgression,
    songKey,
  }: Pick<PracticeSettings, 'songProgression' | 'songKey'>,
  own: readonly OwnProgression[] = [],
): SongInKey | null {
  if (songProgression === null) return null
  const all = [...SONG_PROGRESSIONS, ...own]
  const progression =
    all.find((p) => p.id === songProgression) ??
    all.find((p) => p.id === DEFAULT_SONG_PROGRESSION)
  return progression === undefined ? null : { progression, key: songKey }
}

// A bar for each chord. Only the player's own can hold two in a bar or a slash
// bass: each gets a bar here, and the bass is left out, since it isn't judged.

export function songChordsInKey({ progression, key }: SongInKey): SongChord[] {
  const numerals = progression.bars
    .flat()
    .map(({ root, typeId }) => chordNumeral({ root, typeId }))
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
