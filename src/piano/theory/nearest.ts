// Which inversion of a chord lies nearest to the shape just held (PIANO.md
// §6.10). It knows nothing of any mode, so whatever teaches smooth changes asks
// the same question here.

import { pitchClass } from './notes'
import { chordPitchClasses, type Chord } from './chordTypes'

// An inversion as one hand plays it: every chord tone once, within an octave.
export interface CloseShape {
  // Ascending.
  notes: readonly number[]
  // Which chord tone is at the bottom: 0 root position, 1 first inversion.
  inversion: number
}

export interface RankedShape extends CloseShape {
  // Semitones moved in all, from the shape it was ranked against.
  movement: number
}

// Shapes that differ by no more than this many semitones in all are as near as
// each other: over three fingers it is less than anyone feels.
export const AS_NEAR_SEMITONES = 2

const OCTAVE = 12

// Every inversion of a chord with its lowest note from `low` to `high`, from
// the lowest up. A 9th folds in beside the root.
function closeShapes(chord: Chord, low: number, high: number): CloseShape[] {
  const tones = chordPitchClasses(chord)
  const shapes: CloseShape[] = []
  for (let bottom = low; bottom <= high; bottom++) {
    const inversion = tones.indexOf(pitchClass(bottom))
    if (inversion < 0) continue
    const notes = tones
      .map((tone) => bottom + pitchClass(tone - bottom))
      .sort((a, b) => a - b)
    shapes.push({ notes, inversion })
  }
  return shapes
}

// How far the voices move in all, in semitones. They keep their order, bottom
// to bottom and top to top, which is always the least they can move. Going to
// a chord with more notes, one voice splits in two; to one with fewer, two join.
export function voiceMovement(
  from: readonly number[],
  to: readonly number[],
): number {
  const [many, few] = from.length >= to.length ? [from, to] : [to, from]
  if (few.length === 0) return 0
  // best[j]: the least movement with the voices so far spread over few[0..j].
  let best = few.map(() => Infinity)
  many.forEach((note, i) => {
    best = few.map((target, j) => {
      const before =
        i === 0
          ? j === 0
            ? 0
            : Infinity
          : Math.min(best[j] ?? Infinity, best[j - 1] ?? Infinity)
      return before + Math.abs(note - target)
    })
  })
  return best.at(-1) ?? 0
}

// Every shape of the chord within an octave of the held one, nearest first; an
// equal movement goes to the lower. For the nearest that also stays in some
// part of the keyboard, or the nearest of one inversion, take the first that
// fits. Played on and on, the nearest shape alone climbs or falls with the
// roots, a fifth in one round of C F Bdim Em Am Dm G C.
export function rankShapes(
  from: readonly number[],
  chord: Chord,
): RankedShape[] {
  const low = Math.min(...from)
  return closeShapes(chord, low - OCTAVE, low + OCTAVE)
    .map((shape) => ({ ...shape, movement: voiceMovement(from, shape.notes) }))
    .sort((a, b) => a.movement - b.movement)
}

// The shapes that count as nearest, the very nearest first: usually one, and
// two when up and down are as near, as after a whole step or a tritone.
export function nearestShapes(
  from: readonly number[],
  chord: Chord,
): RankedShape[] {
  const ranked = rankShapes(from, chord)
  const least = ranked[0]?.movement ?? 0
  return ranked.filter((s) => s.movement <= least + AS_NEAR_SEMITONES)
}

// The close shape of the chord these keys hold, or null when they hold none:
// their top notes, so a left hand's bass may lie below it. Whether that bass
// and any foreign note are allowed is the matcher's question.
export function heldShape(
  held: Iterable<number>,
  chord: Chord,
): readonly number[] | null {
  const tones = new Set(chordPitchClasses(chord))
  const notes = [...held]
    .filter((note) => tones.has(pitchClass(note)))
    .sort((a, b) => a - b)
    .slice(-tones.size)
  const span = (notes.at(-1) ?? 0) - (notes[0] ?? 0)
  const whole = new Set(notes.map(pitchClass)).size === tones.size
  return whole && span < OCTAVE ? notes : null
}
