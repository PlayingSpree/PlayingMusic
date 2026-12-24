import { describe, expect, it } from 'vitest'
import { printedNumbers, tempoChanges, type TempoDirection } from './written'

describe('printedNumbers', () => {
  it('are the file’s, a pickup being bar 0', () => {
    expect(printedNumbers([0, 1, 2, 3])).toEqual([0, 1, 2, 3])
  })

  it('go by the bar before for one left out of the count', () => {
    expect(printedNumbers([0, 1, 2, undefined, 3])).toEqual([0, 1, 2, 2, 3])
    expect(printedNumbers([undefined, 1, 2])).toEqual([0, 1, 2])
  })

  it('may give one bar in two halves the same number', () => {
    expect(printedNumbers([1, 2, 2, 3])).toEqual([1, 2, 2, 3])
  })

  it('are none where they don’t count up', () => {
    expect(printedNumbers([1, 2, 1, 2])).toBeNull()
    expect(printedNumbers([1, 1, 1, 1])).toBeNull()
    expect(printedNumbers([1, NaN, 3])).toBeNull()
    expect(printedNumbers([undefined, undefined])).toBeNull()
    expect(printedNumbers([])).toBeNull()
  })
})

describe('tempoChanges', () => {
  const other = { mark: null, words: null, onlyHeard: false }
  const mark = (at: number, tempo: number): TempoDirection => ({
    ...other,
    at,
    mark: tempo,
  })
  const allegro = (at: number, tempo: number): TempoDirection => ({
    ...other,
    at,
    words: { tempo, usual: 130 },
  })

  it('keeps the tempo of words with another mark after them in the bar', () => {
    expect(tempoChanges([allegro(0, 132), mark(0.5, 60)], 60)).toEqual([
      { at: 0, tempo: 132, marked: true },
      { at: 0.5, tempo: 60, marked: true },
    ])
  })

  it('leaves out the one the library makes up for words', () => {
    expect(tempoChanges([allegro(0, 130), mark(0.5, 60)], 60)).toEqual([
      { at: 0.5, tempo: 60, marked: true },
    ])
    // The last goes on at what the file last gave.
    expect(tempoChanges([allegro(0, 130)], 90)).toEqual([
      { at: 0, tempo: 90, marked: false },
    ])
  })

  it('takes the usual tempo of words where the file does give it', () => {
    expect(tempoChanges([allegro(0, 130)], 130)).toEqual([
      { at: 0, tempo: 130, marked: true },
    ])
  })

  it('counts a tempo only heard as marked, and other words not', () => {
    const at = 0
    expect(tempoChanges([{ ...other, at, onlyHeard: true }], 90)).toEqual([
      { at, tempo: 90, marked: true },
    ])
    expect(tempoChanges([{ ...other, at }], 90)).toEqual([
      { at, tempo: 90, marked: false },
    ])
  })
})
