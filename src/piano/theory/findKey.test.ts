import { describe, expect, it } from 'vitest'
import { readChordName } from './chordNames'
import { findKey } from './findKey'
import { keyName, PROGRESSIONS, progressionInKey } from './progressions'

const keyOf = (text: string) => {
  const chords = text.split(' ').map((name) => {
    const chord = readChordName(name)
    if (chord === null) throw new Error(name)
    return { root: chord.root.pc, typeId: chord.typeId }
  })
  const { key, mode } = findKey(chords)
  return keyName(key, mode)
}

describe('findKey', () => {
  it.each([
    ['C G Am F', 'C major'],
    ['Am F C G', 'A minor'],
    ['G D Em C', 'G major'],
    ['Dm7 G7 Cmaj7', 'C major'],
    ['F G C', 'C major'],
    ['Dm G C F', 'C major'],
    ['Bb F Gm Eb', 'B♭ major'],
    ['C F', 'C major'],
    // Chords from outside the key.
    ['C7 F7 C7 G7', 'C major'],
    ['C E7 Am F', 'C major'],
    ['C A7 Dm G7', 'C major'],
    ['C Am Ab Bb E7 C', 'C major'],
    // Coming home to the chord it left says more than any borrowed one.
    ['E C D E', 'E major'],
    ['Bb Gb Ab Bb', 'B♭ major'],
    ['C Eb F Ab Bb C', 'C major'],
    ['C F#m7b5 B7 Em A7 Dm G7 C', 'C major'],
    ['Am G F E', 'A minor'],
    ['Am Dm G C F Bdim E7 Am', 'A minor'],
    ['Cm Ab Fm G7', 'C minor'],
    ['F#m D A E', 'F♯ minor'],
  ])('%s is in %s', (text, key) => {
    expect(keyOf(text)).toBe(key)
  })

  it('finds the key of most of the list’s own progressions', () => {
    const missed = PROGRESSIONS.filter((p) => {
      const chords = progressionInKey(p, 3)
        .flat()
        .map(({ chord }) => ({ root: chord.root, typeId: chord.type.id }))
      const { key, mode } = findKey(chords)
      return key !== 3 || mode !== p.mode
    })
    // vi IV I V starts on its minor chord, and is that minor key's list entry
    // too.
    expect(missed.map((p) => p.id)).toEqual(['six-four-one-five'])
  })

  it('hears a bridge as a visit, however many chords it has', () => {
    const verse = 'C Am F G C Am F G'
    const bridge = 'Ab Bb Eb G Cm Fm Bb G7'
    expect(keyOf(`${verse} ${verse} ${bridge} ${verse}`)).toBe('C major')
  })

  it('says C major of nothing', () => {
    expect(findKey([])).toEqual({ key: 0, mode: 'major' })
  })
})
