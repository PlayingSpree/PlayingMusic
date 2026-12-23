import { describe, expect, it } from 'vitest'
import { chordPitchClasses, CHORD_TYPES } from './chordTypes'
import { identifyChord } from './identify'

const id = (...notes: number[]) => {
  const chord = identifyChord(notes)
  return chord === null ? null : `${chord.root}:${chord.type.id}`
}

describe('identifyChord (§6.7)', () => {
  it('names a chord in any order, spread and doubling', () => {
    expect(id(60, 64, 67)).toBe('0:maj')
    expect(id(48, 60, 67, 76)).toBe('0:maj')
    expect(id(48, 52, 55, 58)).toBe('0:dom7')
  })

  it('names an inversion by its root', () => {
    expect(id(52, 55, 60)).toBe('0:maj')
  })

  it('takes the lowest note as root where two names fit', () => {
    expect(id(48, 52, 55, 57)).toBe('0:maj6')
    expect(id(45, 48, 52, 55)).toBe('9:min7')
  })

  it('knows every chord type, on every root', () => {
    for (const type of CHORD_TYPES) {
      for (let root = 0; root < 12; root++) {
        const [bass = 0, ...rest] = chordPitchClasses({ root, type })
        const chord = identifyChord([bass, ...rest.map((pc) => pc + 12)])
        expect(chord, `${root}:${type.id}`).not.toBeNull()
        expect(chord?.root).toBe(root)
      }
    }
  })

  it('is null for what is no chord it knows', () => {
    expect(id()).toBeNull()
    expect(id(60)).toBeNull()
    expect(id(60, 61, 62)).toBeNull()
  })
})
