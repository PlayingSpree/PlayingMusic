import { describe, expect, it } from 'vitest'
import { pitchClass } from './notes'
import {
  barAccidentals,
  barTicks,
  beatTicks,
  nearestNote,
  noteName,
  spellInKey,
  spotsOf,
  staffStep,
  strayHand,
  type Score,
  type ScoreEvent,
} from './score'
import { keySignatureAlterations, spellMidiNote, spellRoot } from './spelling'
import { spellMajorKeyTonic, spellSignatureTonic } from './spelling'

const n = (midi: number) => spellMidiNote(midi, spellRoot(pitchClass(midi)))
const event = (ticks: number, ...midis: number[]): ScoreEvent => ({
  ticks,
  notes: midis.map(n),
})

const score: Score = {
  signature: spellMajorKeyTonic(0),
  time: { beats: 4, beatValue: 4 },
  bars: [
    { rh: [event(24, 72), event(24, 74)], lh: [event(48, 48, 55)] },
    { rh: [event(24), event(24, 76)], lh: [event(12, 50), event(36)] },
  ],
}

describe('time', () => {
  it('knows a bar and a beat', () => {
    expect(barTicks({ beats: 4, beatValue: 4 })).toBe(48)
    expect(barTicks({ beats: 3, beatValue: 4 })).toBe(36)
    expect(barTicks({ beats: 6, beatValue: 8 })).toBe(36)
    expect(beatTicks({ beats: 3, beatValue: 4 })).toBe(12)
    expect(beatTicks({ beats: 6, beatValue: 8 })).toBe(18)
  })
})

describe('spotsOf', () => {
  it('puts together what starts together, across the hands', () => {
    const spots = spotsOf(score).map(({ bar, at, notes }) => ({
      bar,
      at,
      notes: notes.map(({ note, hand }) => `${hand}${note.midi}`),
    }))
    expect(spots).toEqual([
      { bar: 0, at: 0, notes: ['rh72', 'lh48', 'lh55'] },
      { bar: 0, at: 24, notes: ['rh74'] },
      { bar: 1, at: 48, notes: ['lh50'] },
      { bar: 1, at: 72, notes: ['rh76'] },
    ])
  })
})

describe('barAccidentals', () => {
  const glyphs = (key: number, midis: number[]) =>
    barAccidentals(
      midis.map((midi) => ({
        ticks: 12,
        notes: [spellInKey(midi, spellMajorKeyTonic(key))],
      })),
      spellMajorKeyTonic(key),
    ).flat()

  it('leaves out what the signature says', () => {
    expect(glyphs(7, [66, 67])).toEqual([null, null]) // F♯ in G
  })

  it('writes a change once a bar, and takes it back', () => {
    // C major: F, F♯, F♯ again, F natural.
    expect(glyphs(0, [65, 66, 66, 65])).toEqual([null, '#', null, 'n'])
    // B natural in F.
    expect(glyphs(5, [71])).toEqual(['n'])
  })

  it('counts each octave by itself', () => {
    expect(glyphs(0, [66, 78])).toEqual(['#', '#'])
  })
})

describe('spellInKey', () => {
  it('spells every key in every signature, at the right height', () => {
    for (let key = 0; key < 12; key++) {
      const tonic = spellMajorKeyTonic(key)
      const own = keySignatureAlterations(tonic)
      for (let midi = 36; midi <= 84; midi++) {
        const note = spellInKey(midi, tonic)
        expect(note.midi).toBe(midi)
        expect(note.pc).toBe(pitchClass(midi))
        const diatonic = [...own].some(
          ([letter, accidental]) =>
            letter === note.letter && accidental === note.accidental,
        )
        const inKey = [0, 2, 4, 5, 7, 9, 11].includes((midi - key + 120) % 12)
        expect(diatonic).toBe(inKey)
      }
    }
  })

  it('leans the way the signature does', () => {
    expect(noteName(spellInKey(66, spellMajorKeyTonic(0)))).toBe('F♯')
    expect(noteName(spellInKey(66, spellMajorKeyTonic(5)))).toBe('G♭')
  })
})

describe('where a note sits', () => {
  it('counts lines and spaces from its letter', () => {
    expect(staffStep(n(60))).toBe(28)
    expect(staffStep(n(64))).toBe(30)
    expect(staffStep(n(43))).toBe(18)
  })

  it('draws a stray key by the note it is nearest', () => {
    const [both, right] = spotsOf(score)
    if (both === undefined || right === undefined) throw new Error('no spots')
    expect(strayHand(71, both)).toBe('rh')
    expect(strayHand(57, both)).toBe('lh')
    expect(strayHand(57, right)).toBe('rh')
    expect(nearestNote(57, both)?.note.midi).toBe(55)
  })
})

describe('spellSignatureTonic', () => {
  it('names the key of a signature, in sharps or flats', () => {
    const names = [-7, -3, -1, 0, 1, 4, 6, 7].map((fifths) =>
      noteName(spellSignatureTonic(fifths)),
    )
    expect(names).toEqual(['C♭', 'E♭', 'F', 'C', 'G', 'E', 'F♯', 'C♯'])
  })

  it('can place every key under any of them', () => {
    for (let fifths = -7; fifths <= 7; fifths++) {
      const tonic = spellSignatureTonic(fifths)
      for (let midi = 48; midi < 60; midi++) {
        expect(spellInKey(midi, tonic).midi).toBe(midi)
      }
    }
  })
})
