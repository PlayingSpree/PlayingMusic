import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  MAX_FILE_BYTES,
  pieceName,
  readScoreFile,
  wrongKind,
  type ScoreContent,
} from './file'

const bytes = (text: string) => new TextEncoder().encode(text)
const utf16 = (text: string, bigEndian = false) => {
  const view = new DataView(new ArrayBuffer(2 + text.length * 2))
  view.setUint16(0, 0xfeff, !bigEndian)
  ;[...text].forEach((c, i) =>
    view.setUint16(2 + i * 2, c.charCodeAt(0), !bigEndian),
  )
  return new Uint8Array(view.buffer)
}
const kindOf = (content: ScoreContent | null) => content?.kind ?? null

describe('readScoreFile', () => {
  it('lets XML through as text, whatever it is written in', () => {
    const file = readFileSync(
      new URL('./testScores/two-hands.musicxml', import.meta.url),
    )
    expect(kindOf(readScoreFile(new Uint8Array(file)))).toBe('xml')
    for (const xml of [
      bytes('<score-partwise/>'),
      bytes('\n  <score-partwise/>\n'),
      bytes('\ufeff<score-partwise/>'),
      utf16('<score-partwise/>'),
      utf16('<score-partwise/>', true),
    ]) {
      expect(readScoreFile(xml)).toEqual({
        kind: 'xml',
        text: '<score-partwise/>',
      })
    }
  })

  it('lets a zip through as it is', () => {
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])
    expect(readScoreFile(zip)).toEqual({ kind: 'mxl', bytes: zip })
  })

  // The library would fetch such text as an address.
  it('stops everything else', () => {
    for (const other of [
      bytes(''),
      bytes('   \n'),
      bytes('https://example.com/score.xml'),
      bytes('score.mxl'),
      bytes('C D E F G, my own notes'),
      bytes('PK is how a zip starts'),
      bytes('%PDF-1.7'),
      bytes('MThd'),
      bytes('{"kind":"playingmusic-backup"}'),
      utf16('https://example.com/score.xml'),
      new Uint8Array([0xff, 0xfe]),
    ]) {
      expect(readScoreFile(other)).toBeNull()
    }
    const huge = new Uint8Array(MAX_FILE_BYTES + 1).fill(0x3c)
    expect(readScoreFile(huge)).toBeNull()
  })
})

describe('names', () => {
  it('calls a piece after its file', () => {
    expect(pieceName('Gymnopédie No. 1.mxl')).toBe('Gymnopédie No. 1')
    expect(pieceName('waltz')).toBe('waltz')
    expect(pieceName('.xml')).toBe('.xml')
  })

  it('says what to do with a MuseScore file or a PDF', () => {
    expect(wrongKind('Waltz.mscz')).toContain('File → Export → MusicXML')
    expect(wrongKind('Waltz.MSCX')).toContain('MuseScore')
    expect(wrongKind('Waltz.pdf')).toContain('MusicXML')
    for (const fine of ['Waltz.mxl', 'Waltz.musicxml', 'Waltz.xml', 'Waltz']) {
      expect(wrongKind(fine)).toBeNull()
    }
  })
})
