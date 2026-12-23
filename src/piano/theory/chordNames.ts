import type { ChordTypeId } from './chordTypes'
import { spellingOf, type NoteSpelling } from './spelling'

// Chord names as people write them on song sheets: Am, F#7, Bbmaj7, C/E.

export interface WrittenChord {
  root: NoteSpelling
  typeId: ChordTypeId
  bass?: NoteSpelling // the note after a slash, when it isn't the root
}

const SPELLINGS: Record<ChordTypeId, string> = {
  maj: ' M maj major',
  min: 'm min mi minor -',
  dim: 'dim ° o',
  aug: 'aug +',
  sus2: 'sus2',
  sus4: 'sus4 sus',
  maj6: '6 maj6 M6',
  min6: 'm6 min6 mi6 -6',
  add9: 'add9 add2',
  maj7: 'maj7 major7 ma7 M7 j7 Δ Δ7',
  min7: 'm7 min7 mi7 minor7 -7',
  dom7: '7 dom7',
  dim7: 'dim7 °7 o7',
  m7b5: 'm7b5 min7b5 m7-5 -7b5 ø ø7',
  maj9: 'maj9 ma9 M9 Δ9',
  min9: 'm9 min9 mi9 -9',
  dom9: '9 dom9',
  dom11: '11',
  dom13: '13',
}

const TYPES = new Map<string, ChordTypeId>(
  Object.entries(SPELLINGS).flatMap(([typeId, spellings]) =>
    spellings.split(' ').map((s) => [s, typeId as ChordTypeId]),
  ),
)

// M7 and m7 differ only by case, so the lower-cased form is a second try, and
// none at all for a capital M: CM7b5 is no Cm7b5.
function typeOf(suffix: string): ChordTypeId | undefined {
  const plain = suffix.replace(/[()]/g, '').replace(/♭/g, 'b')
  const lower = /^M\d/.test(plain) ? plain : plain.toLowerCase()
  return TYPES.get(plain) ?? TYPES.get(lower)
}

function noteOf(letter: string, mark: string): NoteSpelling {
  const accidental = mark === '' ? '' : /[#♯]/.test(mark) ? '♯' : '♭'
  return spellingOf(letter.toUpperCase() + accidental)
}

const CHORD = /^([A-Ga-g])([#♯b♭]?)([^/]*)(?:\/([A-Ga-g])([#♯b♭]?))?$/

export function readChordName(text: string): WrittenChord | null {
  const [, letter, mark = '', suffix = '', bassLetter, bassMark = ''] =
    CHORD.exec(text) ?? []
  const typeId = typeOf(suffix)
  if (letter === undefined || typeId === undefined) return null
  const root = noteOf(letter, mark)
  const bass =
    bassLetter === undefined ? undefined : noteOf(bassLetter, bassMark)
  return {
    root,
    typeId,
    ...(bass !== undefined && bass.pc !== root.pc ? { bass } : {}),
  }
}

const LONGEST_NAME = 12 // C♯minor7/G♯ and the like

// A name the app does know at the start of one it doesn't: G7 for G7sus4.
export function closeChordName(text: string): string | null {
  if (!/^[A-G].*[\d/-]/.test(text)) return null
  for (let end = Math.min(text.length - 1, LONGEST_NAME); end > 0; end--) {
    const start = text.slice(0, end)
    if (readChordName(start) !== null) return start.replace(/\($/, '')
  }
  return null
}
