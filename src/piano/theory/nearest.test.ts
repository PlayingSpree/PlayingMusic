import { describe, expect, it } from 'vitest'
import { CHORD_TYPES, getChordType, type ChordTypeId } from './chordTypes'
import {
  AS_NEAR_SEMITONES,
  heldShape,
  nearestShapes,
  rankShapes,
  voiceMovement,
} from './nearest'

const chord = (root: number, typeId: ChordTypeId = 'maj') => ({
  root,
  type: getChordType(typeId),
})
const C_ROOT = [60, 64, 67]
const notesOf = (shapes: { notes: readonly number[] }[]) =>
  shapes.map(({ notes }) => notes)

describe('how far the voices move', () => {
  it('pairs them from the bottom up', () => {
    expect(voiceMovement(C_ROOT, [60, 65, 69])).toBe(3)
    expect(voiceMovement([60, 65, 69], [59, 62, 65])).toBe(8)
    expect(voiceMovement(C_ROOT, C_ROOT)).toBe(0)
  })

  it('splits or joins a voice between chords of different sizes', () => {
    // C E G to C E G B♭: the G splits.
    expect(voiceMovement(C_ROOT, [60, 64, 67, 70])).toBe(3)
    // G B D F to C E G in second inversion: D and F both land on E's side.
    expect(voiceMovement([67, 71, 74, 77], [67, 72, 76])).toBe(4)
  })

  it('is the same both ways', () => {
    const shapes = [C_ROOT, [60, 65, 69], [59, 62, 65, 67], [58, 62, 65, 69]]
    for (const a of shapes) {
      for (const b of shapes) {
        expect(voiceMovement(a, b)).toBe(voiceMovement(b, a))
      }
    }
  })
})

describe('the nearest shape', () => {
  it('leaves shared notes where they are and moves the rest a step', () => {
    // C to A minor: only the G moves, to A.
    expect(nearestShapes(C_ROOT, chord(9, 'min'))).toEqual([
      { notes: [60, 64, 69], inversion: 1, movement: 2 },
    ])
    // C to F: second inversion, C staying put.
    expect(nearestShapes(C_ROOT, chord(5))).toEqual([
      { notes: [60, 65, 69], inversion: 2, movement: 3 },
    ])
    // C to G: first inversion, G staying put.
    expect(nearestShapes(C_ROOT, chord(7))).toEqual([
      { notes: [59, 62, 67], inversion: 1, movement: 3 },
    ])
  })

  it('has two answers where up and down are as near', () => {
    expect(notesOf(nearestShapes(C_ROOT, chord(2)))).toEqual([
      [57, 62, 66],
      [62, 66, 69],
    ])
    expect(notesOf(nearestShapes(C_ROOT, chord(6)))).toEqual([
      [58, 61, 66],
      [61, 66, 70],
    ])
    // C to D minor: 5 up, 7 down. No hand feels which is less.
    expect(
      nearestShapes(C_ROOT, chord(2, 'min')).map((s) => s.movement),
    ).toEqual([5, 7])
  })

  it('has one or two answers between any two triads, the rest clearly farther', () => {
    const triads = (['maj', 'min', 'dim'] as const).flatMap((typeId) =>
      Array.from({ length: 12 }, (_, root) => chord(root, typeId)),
    )
    for (const from of rankShapes(C_ROOT, chord(0)).slice(0, 3)) {
      for (const to of triads) {
        const near = nearestShapes(from.notes, to)
        expect(near.length).toBeLessThanOrEqual(2)
        const [next] = rankShapes(from.notes, to).slice(near.length)
        expect(next!.movement - near[0]!.movement).toBeGreaterThan(
          AS_NEAR_SEMITONES,
        )
      }
    }
  })

  it('never leaves a finger more than a major third to go, from triad to triad', () => {
    for (let root = 0; root < 12; root++) {
      for (const typeId of ['maj', 'min'] as const) {
        const [best] = nearestShapes(C_ROOT, chord(root, typeId))
        best!.notes.forEach((note, i) => {
          expect(Math.abs(note - C_ROOT[i]!)).toBeLessThanOrEqual(4)
        })
      }
    }
  })

  it('is every tone once within an octave, for every type and inversion', () => {
    for (const type of CHORD_TYPES) {
      const size = type.intervals.length
      const ranked = rankShapes(C_ROOT, { root: 3, type })
      for (const { notes, inversion } of ranked) {
        expect(notes).toHaveLength(size)
        expect(notes.at(-1)! - notes[0]!).toBeLessThan(12)
        const bass = 3 + type.intervals[inversion]!.semitones
        expect((notes[0]! - bass + 48) % 12).toBe(0)
      }
      expect(new Set(ranked.map((s) => s.inversion)).size).toBe(size)
    }
  })

  it('gives one inversion, or one part of the keyboard, to who asks for it', () => {
    const ranked = rankShapes(C_ROOT, chord(5))
    expect(ranked.find((s) => s.inversion === 0)?.notes).toEqual([65, 69, 72])
    expect(ranked.find((s) => s.notes.at(-1)! <= 67)?.notes).toEqual([
      57, 60, 65,
    ])
  })
})

describe('the shape the keys hold', () => {
  it('is the top notes, over any bass of a left hand', () => {
    expect(heldShape([67, 60, 64], chord(0))).toEqual(C_ROOT)
    expect(heldShape([36, 48, 64, 67, 72], chord(0))).toEqual([64, 67, 72])
  })

  it('is nothing while a tone is missing or the hand is spread', () => {
    expect(heldShape([60, 64], chord(0))).toBeNull()
    expect(heldShape([48, 64, 67], chord(0))).toBeNull()
    expect(heldShape([], chord(0))).toBeNull()
  })
})
