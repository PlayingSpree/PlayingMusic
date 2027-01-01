import { describe, expect, it } from 'vitest'
import { fakeBrowser } from '../../shared/testing'
import { NEW_PIECE } from '../practice/pieces/choices'
import {
  emptyPieces,
  newPieceId,
  pieceNamed,
  piecesInOrder,
  PiecesStorage,
  PIECES_STORAGE_KEY,
  replacedPiece,
  sanitizePieces,
  type Piece,
} from './pieces'

const piece = (id: string, more: Partial<Piece> = {}): Piece => ({
  id,
  name: id,
  bars: 32,
  parts: 1,
  part: null,
  openedAt: 0,
  ...more,
})

describe('sanitizePieces', () => {
  it('reads nothing, junk and what it wrote', () => {
    for (const junk of [undefined, null, 'x', [], { pieces: 'none' }]) {
      expect(sanitizePieces(junk)).toEqual(emptyPieces())
    }
    const state = {
      ...emptyPieces(),
      keyboard: 61 as const,
      pieces: [piece('a', { parts: 3, part: 2, openedAt: 9 }), piece('b')],
    }
    expect(sanitizePieces(JSON.parse(JSON.stringify(state)))).toEqual(state)
  })

  it('drops what can’t be a piece and mends the rest', () => {
    const { keyboard, pieces } = sanitizePieces({
      keyboard: 50,
      pieces: [
        null,
        { name: 'no id' },
        { id: 'no name' },
        { id: 'a', name: 'A', bars: -1, parts: 0, part: 4, openedAt: 'x' },
        { id: 'a', name: 'twice' },
      ],
    })
    expect(keyboard).toBeNull()
    expect(pieces).toEqual([piece('a', { name: 'A', bars: 0 })])
  })
})

describe('choices and marks', () => {
  const read = (more: object) =>
    sanitizePieces({ pieces: [{ ...piece('a', { bars: 4 }), ...more }] })
      .pieces[0]

  it('are read back as written', () => {
    const more = {
      choices: {
        ...NEW_PIECE,
        hands: 'right' as const,
        bars: { from: 1, to: 2 },
        pace: 'time' as const,
        speed: 85,
        climbs: true,
        repeats: true,
      },
      marks: [
        { bar: 1, slips: 3, clean: 2 },
        { bar: 3, slips: 0, clean: 0 },
      ],
    }
    expect(read(more)).toEqual(piece('a', { bars: 4, ...more }))
  })

  it('keep where in its bars a loop starts and ends, if that is a place', () => {
    const bars = (loop: object) =>
      read({ choices: { bars: { from: 1, to: 2, ...loop } } })?.choices?.bars
    expect(bars({ start: 0.75, end: 1 / 3 })).toEqual({
      ...{ from: 1, to: 2 },
      ...{ start: 0.75, end: 1 / 3 },
    })
    const whole = { from: 1, to: 2 }
    expect(bars({ start: '1', end: -1 })).toStrictEqual(whole)
    expect(bars({ start: 0, end: null })).toStrictEqual(whole)
    // Over before it starts.
    const empty = { from: 1, to: 1, start: 0.5, end: 0.5 }
    expect(bars(empty)).toStrictEqual({ from: 1, to: 1 })
  })

  it('may be missing, as before there were any', () => {
    expect(Object.keys(read({}) ?? {})).toEqual(Object.keys(piece('a')))
  })

  it('are waited for at first, where they are from before the beat', () => {
    const read60 = read({ choices: { hands: 'left', bars: null } })?.choices
    expect(read60).toEqual({ ...NEW_PIECE, hands: 'left' })
    for (const speed of [62, 0, 500, '80', null]) {
      const choices = { hands: 'left', bars: null, pace: 'soon', speed }
      expect(read({ choices })?.choices).toEqual(read60)
    }
  })

  it('have no option on that isn’t said to be, as before there were any', () => {
    const before = { hands: 'left', bars: null, pace: 'time', speed: 75 }
    expect(read({ choices: before })?.choices).toEqual({
      ...NEW_PIECE,
      ...before,
    })
    const odd = {
      ...before,
      ...{ climbs: 1, straightOn: 'on', earlyLate: 'yes', stallWaits: null },
    }
    expect(read({ choices: odd })?.choices).toEqual({ ...NEW_PIECE, ...before })
  })

  it('are mended or dropped where they make no sense', () => {
    expect(
      read({
        choices: { hands: 'feet', bars: { from: 2, to: 4 } },
        marks: [
          null,
          { bar: 4, slips: 1, clean: 0 },
          { bar: 0, slips: -1, clean: 0 },
          { bar: 2, slips: 1, clean: 3 },
          { bar: 1, slips: 1 },
        ],
      }),
    ).toEqual(
      piece('a', {
        bars: 4,
        choices: NEW_PIECE,
        marks: [
          { bar: 1, slips: 1, clean: 0 },
          { bar: 2, slips: 1, clean: 0 },
        ],
      }),
    )
    expect(read({ choices: 'x', marks: 'y' })).toEqual(piece('a', { bars: 4 }))
  })

  it('stay with a new file that has as many bars', () => {
    const before = piece('a', {
      choices: { ...NEW_PIECE, hands: 'left', bars: { from: 0, to: 1 } },
      marks: [{ bar: 0, slips: 1, clean: 0 }],
    })
    const { choices, marks } = before
    expect(replacedPiece(before, { bars: 32, parts: 1 })).toEqual(before)
    // Another instrument may be the piano's now, but the bars are the same.
    expect(replacedPiece(before, { bars: 32, parts: 2 })).toMatchObject({
      choices,
      marks,
    })
    expect(replacedPiece(before, { bars: 31, parts: 1 })).toEqual(
      piece('a', { bars: 31 }),
    )
  })
})

describe('finger numbers', () => {
  const read = (fingers: unknown) =>
    sanitizePieces({ pieces: [{ ...piece('a', { bars: 4 }), fingers }] })
      .pieces[0]?.fingers
  const one = { bar: 3, at: 0.25, hand: 'right', midi: 60, finger: 2 }

  it('are read back as written, a hidden one too', () => {
    const hidden = { ...one, at: 0.5, finger: null }
    expect(read([one, hidden])).toEqual([one, hidden])
  })

  it('are dropped where they make no sense, and there once', () => {
    const junk = [
      ...[null, 'x', {}, { ...one, bar: 4 }, { ...one, bar: -1 }],
      ...[
        { ...one, at: -1 },
        { ...one, at: '0' },
        { ...one, hand: 'both' },
      ],
      ...[
        { ...one, midi: 128 },
        { ...one, midi: 60.5 },
      ],
      ...[
        { ...one, finger: 0 },
        { ...one, finger: 6 },
      ],
      { bar: 0, at: 0, hand: 'left', midi: 40 },
    ]
    expect(read([...junk, one, { ...one, finger: 3 }])).toEqual([
      { ...one, finger: 3 },
    ])
    for (const none of [undefined, 'x', {}, junk]) {
      expect(read(none)).toBeUndefined()
    }
  })
})

describe('PiecesStorage', () => {
  it('has a key of its own, shared between windows', () => {
    const browser = fakeBrowser()
    const here = new PiecesStorage(browser.open())
    const there = new PiecesStorage(browser.open())
    here.update((state) => ({ ...state, pieces: [piece('a')] }))
    there.update((state) => ({
      ...state,
      pieces: [...state.pieces, piece('b')],
    }))
    expect(here.state.pieces.map(({ id }) => id)).toEqual(['a', 'b'])
    expect([...browser.data.keys()]).toEqual([PIECES_STORAGE_KEY])
  })
})

describe('the list', () => {
  const state = {
    ...emptyPieces(),
    pieces: [piece('Waltz', { openedAt: 1 }), piece('Élégie', { openedAt: 2 })],
  }

  it('has the last played on top', () => {
    expect(piecesInOrder(state).map(({ id }) => id)).toEqual([
      'Élégie',
      'Waltz',
    ])
  })

  it('knows a name in any case', () => {
    expect(pieceNamed(state, 'waltz')?.id).toBe('Waltz')
    expect(pieceNamed(state, 'e\u0301le\u0301gie')?.id).toBe('Élégie')
    expect(pieceNamed(state, 'Waltz 2')).toBeNull()
  })

  it('keeps what was picked for a file with as many bars', () => {
    const before = piece('a', { parts: 2, part: 1, openedAt: 7 })
    expect(replacedPiece(before, { bars: 32, parts: 2 })).toEqual(before)
    expect(replacedPiece(before, { bars: 33, parts: 2 })).toEqual({
      ...before,
      bars: 33,
      part: null,
    })
    expect(replacedPiece(before, { bars: 32, parts: 1 }).part).toBeNull()
  })

  it('gives every piece an id of its own', () => {
    expect(newPieceId(1, 0.5)).not.toBe(newPieceId(1, 0.6))
    expect(newPieceId()).toMatch(/^[a-z0-9]+-[a-z0-9]+$/)
  })
})

describe('trouble notes', () => {
  const read = (trouble: unknown) =>
    sanitizePieces({ pieces: [{ ...piece('a', { bars: 4 }), trouble }] })
      .pieces[0]?.trouble
  const one = { bar: 3, at: 0.25, hand: 'right', midi: 60, slips: 4, clean: 1 }

  it('are read back, but for those that make no sense', () => {
    const junk = [
      ...[
        { ...one, slips: 0 },
        { ...one, slips: 'x' },
        { ...one, bar: 4 },
      ],
      null,
    ]
    expect(read([one, ...junk])).toEqual([one])
    expect(read([{ ...one, clean: 3 }])).toEqual([{ ...one, clean: 0 }])
    expect(read(junk)).toBeUndefined()
  })
})
