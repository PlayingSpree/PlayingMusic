import { describe, expect, it } from 'vitest'
import { ALL_PITCH_CLASSES } from './notes'
import { CHORD_TYPES, chordPitchClasses } from './chordTypes'
import {
  chordNumeral,
  getProgression,
  keyName,
  keySignatureTonic,
  parseBars,
  PROGRESSIONS,
  progressionInKey,
} from './progressions'
import { SONGS } from './songs'
import { formatSpelling, spellChord, spellingOf } from './spelling'

const names = (id: string, key: string) =>
  progressionInKey(getProgression(id), spellingOf(key).pc)
    .flat()
    .map(({ root, chord, bass }) => {
      const suffix = { maj: '', min: 'm', dim: '°', dom7: '7' }
      const type = suffix[chord.type.id as keyof typeof suffix]
      const slash = bass === root ? '' : `/${formatSpelling(bass)}`
      return `${formatSpelling(root)}${type}${slash}`
    })
    .join(' ')

describe('progressions', () => {
  it('has no two under one id', () => {
    const ids = [...PROGRESSIONS, ...SONGS].map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('names the chords as the key does', () => {
    expect(names('one-six-four-five', 'C')).toBe('C Am F G')
    expect(names('one-five-six-four', 'E♭')).toBe('E♭ B♭ Cm A♭')
    expect(names('six-four-one-five', 'B')).toBe('G♯m E B F♯')
    expect(names('circle-of-fifths', 'C')).toBe('C F B° Em Am Dm G C')
    expect(names('bass-run-down', 'C')).toBe('C C/B Am C/G F C/E G')
    expect(names('twelve-bar-blues', 'C')).toBe('C C C C F F C C G F C C')
    expect(names('twelve-bar-blues', 'G')).toBe('G G G G C C G G D C G G')
    expect(names('minor-one-six-three-seven', 'A')).toBe('Am F C G')
    expect(names('minor-walk-down', 'C♯')).toBe('C♯m B A G♯')
  })

  it('keeps each name of a bar’s chords on its numeral', () => {
    expect(parseBars('I vi | ♭VII7')).toEqual([
      [
        { root: { semitones: 0, degree: 1 }, typeId: 'maj' },
        { root: { semitones: 9, degree: 6 }, typeId: 'min' },
      ],
      [{ root: { semitones: 10, degree: 7 }, typeId: 'dom7' }],
    ])
    expect(() => parseBars('I | | V')).toThrow()
    expect(() => parseBars('I | iiii')).toThrow()
  })

  it('writes each chord back as the numeral it came from', () => {
    const text = 'I ii iii° ♭VI7 | Imaj7 iv6 V6/7 ♭III/♭7 | ii7 vii°'
    const numerals = parseBars(text).map((bar) => bar.map(chordNumeral))
    expect(numerals.map((bar) => bar.join(' ')).join(' | ')).toBe(text)
  })

  it('has a numeral for every chord type', () => {
    for (const { id: typeId } of CHORD_TYPES) {
      const chord = { root: { semitones: 6, degree: 4 }, typeId }
      expect(parseBars(chordNumeral(chord))).toEqual([[chord]])
    }
  })

  it('spares a chord outside the key a double sharp or flat', () => {
    const roots = (bars: string, key: number) =>
      progressionInKey({ bars: parseBars(bars), mode: 'major' }, key)
        .flat()
        .map(({ root }) => formatSpelling(root))
    expect(roots('♯V ♭II', 0)).toEqual(['G♯', 'D♭'])
    expect(roots('♯V', 11)).toEqual(['G'])
    expect(roots('♭II', 1)).toEqual(['D'])
  })

  it('names a key and its signature', () => {
    expect(keyName(3, 'major')).toBe('E♭ major')
    expect(keyName(8, 'minor')).toBe('G♯ minor')
    const signature = (key: number, mode: 'major' | 'minor') =>
      formatSpelling(keySignatureTonic(key, mode))
    expect(signature(1, 'major')).toBe('D♭')
    expect(signature(0, 'minor')).toBe('E♭')
    expect(signature(3, 'minor')).toBe('G♭')
  })

  it.each([...PROGRESSIONS, ...SONGS].map((p) => [p.id, p] as const))(
    '%s works in all twelve keys',
    (_id, progression) => {
      const shape = (key: number) =>
        progressionInKey(progression, key).map((bar) =>
          bar.map(({ chord, bass }) => [
            ...chordPitchClasses(chord).map((pc) => (pc - key + 12) % 12),
            (bass.pc - key + 12) % 12,
          ]),
        )
      for (const key of ALL_PITCH_CLASSES) {
        expect(shape(key)).toEqual(shape(0))
        for (const { chord, root, bass } of progressionInKey(
          progression,
          key,
        ).flat()) {
          expect(root.pc).toBe(chord.root)
          expect(Math.abs(root.accidental)).toBeLessThanOrEqual(1)
          expect(Math.abs(bass.accidental)).toBeLessThanOrEqual(1)
          const tones = spellChord(chord, root)
          expect(tones.map((t) => t.pc)).toEqual(chordPitchClasses(chord))
          // Each tone on a letter of its own, or the chord can't be read.
          expect(new Set(tones.map((t) => t.letter)).size).toBe(tones.length)
        }
      }
    },
  )
})
