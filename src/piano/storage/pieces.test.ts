import { describe, expect, it } from 'vitest'
import { fakeBrowser } from '../../shared/testing'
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
