import { describe, expect, it } from 'vitest'
import {
  spellInKey,
  spellMajorKeyTonic,
  type Spot,
  type SpotNote,
} from '../../theory'
import { faultText, spotNames, strayNames, strayText } from './words'

const spot = (key: number, ...midis: number[]): Spot => ({
  bar: 0,
  at: 0,
  notes: midis.map((midi): SpotNote => ({
    note: spellInKey(midi, spellMajorKeyTonic(key)),
    hand: 'rh',
    event: 0,
  })),
})
const say = (played: number, key: number, ...written: number[]) =>
  strayText(played, spot(key, ...written), spellMajorKeyTonic(key))

describe('strayText', () => {
  it('says how far off a key was read, without naming the note', () => {
    expect(say(76, 7, 74)).toBe('One note too high')
    expect(say(71, 7, 74)).toBe('2 notes too low')
    expect(say(86, 7, 74)).toBe('An octave too high')
    expect(say(50, 7, 74)).toBe('2 octaves too low')
  })

  it('points at the signature or the accidental it missed', () => {
    expect(say(65, 7, 66)).toBe('Look at the key signature') // F for F♯ in G
    expect(say(71, 5, 70)).toBe('Look at the key signature') // B for B♭ in F
    expect(say(65, 0, 66)).toBe('Look at the accidental') // F for F♯ in C
    expect(say(68, 0, 67)).toBe('Half a step too high') // G♯ for G in C
  })

  it('goes by the nearest note of a chord', () => {
    expect(say(74, 0, 48, 72)).toBe('One note too high')
  })
})

describe('names', () => {
  it('spells in the key', () => {
    expect(strayNames([66], spellMajorKeyTonic(5))).toBe('you played G♭')
    expect(strayNames([64, 65, 76], spellMajorKeyTonic(0))).toBe(
      'you played E, F',
    )
    expect(spotNames(spot(7, 66, 50))).toBe('D F♯')
  })
})

describe('faultText', () => {
  const fault = { spot: 0, ms: 4200, writtenTicks: 24, playedTicks: 12.4 }
  it('counts beats where it can', () => {
    expect(faultText({ ...fault, kind: 'short' }, 12)).toBe('1 beat, not 2')
    expect(faultText({ ...fault, kind: 'stop' }, 12)).toBe('stopped 4 s')
    expect(faultText({ ...fault, kind: 'long', writtenTicks: 6 }, 12)).toBe(
      'too long',
    )
    expect(faultText({ ...fault, kind: 'long', playedTicks: 37 }, 12)).toBe(
      '3 beats, not 2',
    )
    // Rounding to what was written would say nothing.
    expect(faultText({ ...fault, kind: 'short', playedTicks: 18.5 }, 12)).toBe(
      'too short',
    )
  })
})
