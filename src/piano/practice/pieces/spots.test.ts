import { describe, expect, it } from 'vitest'
import { keyRange, needsKeyboardSize } from './keyboards'
import { nearestWritten, pieceSpots, spotKeys } from './spots'
import { written } from './testing'
import { likelyPiano } from './written'

const spotsOf = (
  notes: Parameters<typeof written>[0][],
  size: 49 | 61 | 88 = 49,
) => pieceSpots(notes.map(written), keyRange(size))
const keys = (spots: ReturnType<typeof spotsOf>) => spots.map(spotKeys)

describe('pieceSpots', () => {
  it('puts both staves together, in the order of the page', () => {
    const spots = spotsOf([
      { at: 0, midi: 67 },
      { at: 0.25, midi: 69 },
      { at: 0, midi: 43, staff: 1 },
      { at: 0, midi: 50, staff: 1 },
      { at: 0.5, midi: 50, staff: 1 },
      { at: 0.5, midi: 71 },
    ])
    expect(keys(spots)).toEqual([[67, 43, 50], [69], [50, 71]])
    expect(spots.map(({ at }) => at)).toEqual([0, 0.25, 0.5])
  })

  it('takes triplets that don’t quite add up as one moment', () => {
    const third = 1 / 12
    const spots = spotsOf([
      { at: third + third + third, midi: 60 },
      { at: 0.25, midi: 48, staff: 1 },
    ])
    expect(keys(spots)).toEqual([[60, 48]])
  })

  it('asks for a key once where two voices meet on it', () => {
    expect(
      keys(
        spotsOf([
          { at: 0, midi: 60 },
          { at: 0, midi: 60, staff: 1 },
        ]),
      ),
    ).toEqual([[60]])
  })

  it('leaves out tied and grace notes, and lets a grace note be played', () => {
    const spots = spotsOf([
      { at: 0, midi: 74 },
      { at: 0.5, midi: 74, kind: 'tied' },
      { at: 0.5, midi: 54, staff: 1 },
      { at: 0.75, midi: 71, kind: 'grace' },
      { at: 0.75, midi: 69 },
      { at: 1, midi: 66 },
      { at: 1.25, midi: 67 },
    ])
    expect(keys(spots)).toEqual([[74], [54], [69], [66], [67]])
    expect(spots.map(({ free }) => [...free])).toEqual([[], [], [71], [71], []])
  })

  it('lets a trill’s keys be played for as long as it lasts', () => {
    const spots = spotsOf([
      { at: 0, midi: 50, staff: 1 },
      { at: 0.25, midi: 66, length: 0.5, ornament: 'trill' },
      { at: 0.5, midi: 50, staff: 1 },
      { at: 0.75, midi: 67 },
      { at: 1, midi: 69 },
      { at: 1.25, midi: 71 },
    ])
    const trill = [64, 65, 66, 67, 68]
    expect(spots.map(({ free }) => [...free].toSorted())).toEqual([
      [],
      trill,
      trill,
      trill,
      trill, // one more: the trill may have finished the spot before
      [],
    ])
  })

  it('lets a tremolo repeat its own key only', () => {
    const [first] = spotsOf([{ at: 0, midi: 60, ornament: 'tremolo' }])
    expect([...(first?.free ?? [])]).toEqual([60])
  })

  it('leaves what is past the keyboard to the app', () => {
    const notes = [
      { at: 0, midi: 88 }, // ahead of the first spot: nobody's
      { at: 0.25, midi: 84 },
      { at: 0.25, midi: 86 },
      { at: 0.5, midi: 91 },
      { at: 0.75, midi: 35, staff: 1 },
      { at: 1, midi: 36, staff: 1 },
    ]
    const small = spotsOf(notes)
    expect(keys(small)).toEqual([[84], [36]])
    expect(small.map(({ app }) => app.map((n) => n.midi))).toEqual([
      [86, 91, 35],
      [],
    ])
    const full = spotsOf(notes, 88)
    expect(keys(full)).toEqual([[88], [84, 86], [91], [35], [36]])
    expect(full.every(({ app }) => app.length === 0)).toBe(true)
  })

  it('knows a chord no hand can hold at once', () => {
    const rolled = (notes: Parameters<typeof spotsOf>[0]) =>
      spotsOf(notes)[0]?.rolled
    expect(
      rolled([
        { at: 0, midi: 43, staff: 1 },
        { at: 0, midi: 59, staff: 1 },
      ]),
    ).toBe(true)
    expect(rolled([{ at: 0, midi: 60, rolled: true }])).toBe(true)
    expect(
      rolled([
        { at: 0, midi: 43, staff: 1 },
        { at: 0, midi: 55, staff: 1 },
        { at: 0, midi: 79 },
      ]),
    ).toBe(false)
  })
})

describe('needsKeyboardSize', () => {
  it('asks only for a note to play past 49 keys', () => {
    const asks = (midi: number, kind?: 'grace') =>
      needsKeyboardSize([written({ at: 0, midi, ...(kind && { kind }) })])
    expect([36, 84].map((midi) => asks(midi))).toEqual([false, false])
    expect([35, 85].map((midi) => asks(midi))).toEqual([true, true])
    expect(asks(91, 'grace')).toBe(false)
  })
})

describe('nearestWritten', () => {
  it('reads a stray key against the closest note', () => {
    const [spot] = spotsOf([
      { at: 0, midi: 43, staff: 1 },
      { at: 0, midi: 67 },
    ])
    expect(spot && nearestWritten(45, spot)?.midi).toBe(43)
    expect(spot && nearestWritten(66, spot)?.midi).toBe(67)
  })
})

describe('likelyPiano', () => {
  it('goes by name, then by two staves', () => {
    const violin = { name: 'Violin', staves: 1 }
    expect(likelyPiano([violin, { name: 'Piano', staves: 1 }])).toBe(1)
    expect(likelyPiano([violin, { name: 'Celesta', staves: 2 }])).toBe(1)
    expect(likelyPiano([violin, violin])).toBe(0)
  })
})
