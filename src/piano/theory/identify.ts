import { chordPitchClasses, CHORD_TYPES, type Chord } from './chordTypes'
import { pitchClass } from './notes'

// The chord these notes make, whatever their order and doubling (PIANO.md
// §6.7), or null when they make none the app knows. Some note sets have two
// names (C6 is Am7 over C); the one rooted on the lowest note wins, since
// that is the bass the player chose.
export function identifyChord(notes: Iterable<number>): Chord | null {
  const sorted = [...notes].sort((a, b) => a - b)
  const pcs = [...new Set(sorted.map(pitchClass))]
  for (const root of pcs) {
    for (const type of CHORD_TYPES) {
      const chord = { root, type }
      const tones = new Set(chordPitchClasses(chord))
      if (tones.size === pcs.length && pcs.every((pc) => tones.has(pc))) {
        return chord
      }
    }
  }
  return null
}
