import { describe, expect, it } from 'vitest'
import { CHORD_TYPES } from './chordTypes'
import { closeChordName, readChordName } from './chordNames'
import { formatSpelling } from './spelling'

const read = (text: string) => {
  const chord = readChordName(text)
  if (chord === null) return null
  const bass = chord.bass ? `/${formatSpelling(chord.bass)}` : ''
  return `${formatSpelling(chord.root)} ${chord.typeId}${bass}`
}

describe('readChordName', () => {
  it('reads the spellings song sheets use', () => {
    const same: Record<string, string[]> = {
      'C maj': ['C', 'c', 'CM', 'Cmaj'],
      'A min': ['Am', 'am', 'A-', 'Amin', 'AMIN'],
      'B♭ maj': ['Bb', 'bb', 'B♭'],
      'B min': ['Bm', 'bm'],
      'F♯ dom7': ['F#7', 'f#7', 'F♯7'],
      'C maj7': ['Cmaj7', 'CM7', 'CMaj7', 'CΔ', 'C(maj7)'],
      'C min7': ['Cm7', 'Cmin7', 'C-7'],
      'B m7b5': ['Bm7b5', 'Bm7♭5', 'Bø', 'B-7b5'],
      'B dim7': ['Bdim7', 'B°7', 'Bo7'],
      'D sus4': ['Dsus4', 'Dsus'],
      'C add9': ['Cadd9', 'C(add9)', 'Cadd2'],
      'E♭ dim': ['Ebdim', 'E♭°'],
    }
    for (const [chord, spellings] of Object.entries(same)) {
      for (const spelling of spellings) expect(read(spelling)).toBe(chord)
    }
  })

  it('reads the note after a slash, unless it is the root', () => {
    expect(read('C/E')).toBe('C maj/E')
    expect(read('Am7/G')).toBe('A min7/G')
    expect(read('D/F#')).toBe('D maj/F♯')
    expect(read('C/C')).toBe('C maj')
  })

  it('has a spelling for every chord type', () => {
    const types = new Set(
      'C Cm Cdim C+ Csus2 Csus4 C6 Cm6 Cadd9 Cmaj7 Cm7 C7 Cdim7 Cm7b5 Cmaj9 Cm9 C9 C11 C13'
        .split(' ')
        .map((name) => readChordName(name)?.typeId),
    )
    expect(types).toEqual(new Set(CHORD_TYPES.map((t) => t.id)))
  })

  it('refuses what is not a chord it knows', () => {
    for (const text of [
      '',
      'H',
      'Verse',
      'Chorus',
      'G7sus4',
      'C5',
      // A major seventh with a flat fifth, not the half-diminished chord.
      'CM7b5',
      'CM7-5',
      'C/',
      '7',
    ]) {
      expect(readChordName(text)).toBeNull()
    }
  })
})

describe('closeChordName', () => {
  it('offers the known chord a name starts with, but not for plain words', () => {
    expect(closeChordName('G7sus4')).toBe('G7')
    expect(closeChordName('Bbmaj7#11')).toBe('Bbmaj7')
    expect(closeChordName('C5')).toBe('C')
    expect(closeChordName('C6/9')).toBe('C6')
    expect(closeChordName('Cm(maj7)')).toBe('Cm')
    for (const word of ['Chorus', 'Verse', 'hello', 'x9']) {
      expect(closeChordName(word)).toBeNull()
    }
  })
})
