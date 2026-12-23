import {
  chordNumeral,
  closeChordName,
  degreeInKey,
  findKey,
  formatSpelling,
  identifyChord,
  pitchClass,
  progressionInKey,
  readChordName,
  spellRoot,
  type Key,
  type OwnProgression,
  type Progression,
  type ProgressionBar,
  type WrittenChord,
} from '../theory'
import { songChordLabel } from './song'

// A progression of the player's own (PIANO.md §6.5): one line of text, typed
// off a song sheet or played on the keyboard, read into degrees of a key.

export const MAX_OWN_CHORDS = 64
export const MIN_OWN_CHORDS = 2

export interface TextChord {
  text: string
  chord: WrittenChord | null // null: not one the app can read
}

export interface TextProblem {
  message: string
  // The words it is about, and what they could be instead.
  fix?: { start: number; end: number; text: string }
}

export interface ReadProgression {
  bars: readonly (readonly TextChord[])[]
  problems: readonly TextProblem[]
}

// Words between spaces, bar lines, commas and dashes. A hyphen in a name (A-7,
// or C- for C minor) stays, one before the next chord (Am-F) splits.
const WORDS = /\||(?:[^\s,;|>–—→-]|-(?![A-Ga-g>]))+/g
const REPEAT_LINE = /^\(?(?:[x×](\d+)|(\d+)[x×])\)?$/i
const NOT_CHORDS = /^(?:[/:.]+|-)$/ // rhythm slashes, repeat dots, a lone dash

// Chords are a bar each, until a line has bar lines: then what stands between
// two of them is one bar. % is the bar before again, and x2 the line again.
export function readProgression(text: string): ReadProgression {
  const bars: TextChord[][] = []
  const problems: TextProblem[] = []
  let lineStart = 0
  for (const line of text.split('\n')) {
    const barred = line.includes('|')
    const firstBar = bars.length
    let bar: TextChord[] | null = null
    for (const { 0: word, index } of line.matchAll(WORDS)) {
      const repeat = REPEAT_LINE.exec(word)
      if (word === '|') {
        bar = null
      } else if (NOT_CHORDS.test(word)) {
        continue
      } else if (word === '%') {
        const before = bars.at(-1)
        if (before !== undefined) bars.push(before)
        else problems.push({ message: '% repeats the bar before it.' })
        bar = null
      } else if (repeat !== null) {
        const lineBars = bars.slice(firstBar)
        const times = Number(repeat[1] ?? repeat[2])
        if (lineBars.length === 0) {
          problems.push({
            message: `${word} goes at the end of the line it repeats.`,
          })
        }
        // Past the limit already says too long; no need to build all of x9999.
        for (let i = 1; i < times && bars.length <= MAX_OWN_CHORDS; i++) {
          bars.push(...lineBars)
        }
        bar = null
      } else {
        const chord = readChordName(word)
        const start = lineStart + index
        if (chord === null) problems.push(unreadable(word, start))
        if (bar === null || !barred) {
          bar = []
          bars.push(bar)
        }
        bar.push({ text: word, chord })
      }
    }
    lineStart += line.length + 1
  }
  const count = bars.flat().length
  if (count > MAX_OWN_CHORDS) {
    problems.push({
      message: `Too long: a progression holds up to ${MAX_OWN_CHORDS} chords.`,
    })
  }
  return { bars, problems }
}

const MAX_SHOWN_WORD = 20

function unreadable(word: string, start: number): TextProblem {
  const close = closeChordName(word)
  const shown =
    word.length > MAX_SHOWN_WORD ? `${word.slice(0, MAX_SHOWN_WORD)}…` : word
  return close === null
    ? { message: `“${shown}” isn’t a chord name.` }
    : {
        message: `The app doesn’t know the chord ${shown}.`,
        fix: { start, end: start + word.length, text: close },
      }
}

const writtenChords = ({ bars }: ReadProgression): WrittenChord[] =>
  bars.flat().flatMap(({ chord }) => (chord === null ? [] : [chord]))

const E_FLAT_MINOR: Key = { key: 3, mode: 'minor' }
const F_SHARP_MAJOR: Key = { key: 6, mode: 'major' }

export function guessKey(read: ReadProgression): Key {
  const chords = writtenChords(read)
  const found = findKey(
    chords.map(({ root, typeId }) => ({ root: root.pc, typeId })),
  )
  // The one key whose relative major is named with the other mark (§3.6). A
  // song written with D♯m keeps its sharps in that one.
  const { key, mode } = E_FLAT_MINOR
  return found.key === key &&
    found.mode === mode &&
    chords.some(({ root }) => root.pc === key && root.accidental > 0)
    ? F_SHARP_MAJOR
    : found
}

// The chords that could be read, as degrees of the key.
export function barsInKey(
  { bars }: ReadProgression,
  { key, mode }: Key,
): ProgressionBar[] {
  return bars
    .map((bar) =>
      bar.flatMap(({ chord }) => {
        if (chord === null) return []
        const { root, typeId, bass } = chord
        return [
          {
            root: degreeInKey(root, key, mode),
            typeId,
            ...(bass && { bass: degreeInKey(bass, key, mode) }),
          },
        ]
      }),
    )
    .filter((bar) => bar.length > 0)
}

const NAME_CHORDS = 4

// What it is called until the player says otherwise: its numerals, as the
// built-in ones are, since the chords' names change with the key. Without the
// bass notes, which would make it hard to read.
export function numeralName(bars: Progression['bars']): string {
  const numerals = bars
    .flat()
    .map(({ root, typeId }) => chordNumeral({ root, typeId }))
  const more = numerals.length > NAME_CHORDS ? ' …' : ''
  return numerals.slice(0, NAME_CHORDS).join(' ') + more
}

const BARS_PER_LINE = 4

// Back to text in the key it was written in, for editing.
export function progressionText(own: OwnProgression): string {
  const bars = progressionInKey(own, own.key).map((bar) =>
    bar
      .map(({ chord, root, bass }) => {
        const slash = bass.pc === root.pc ? '' : `/${formatSpelling(bass)}`
        return songChordLabel(root, chord.type.id) + slash
      })
      .join(' '),
  )
  const barred = own.bars.some((bar) => bar.length > 1)
  const lines: string[] = []
  for (let i = 0; i < bars.length; i += BARS_PER_LINE) {
    const line = bars.slice(i, i + BARS_PER_LINE)
    lines.push(barred ? `| ${line.join(' | ')} |` : line.join(' '))
  }
  return lines.join('\n')
}

// Another bar at the end, on a line that may be written with bar lines.
export function addChord(text: string, name: string): string {
  const before = text.trimEnd()
  if (before === '') return name
  const line = before.slice(before.lastIndexOf('\n') + 1)
  if (!line.includes('|')) return `${before} ${name}`
  return before.endsWith('|') ? `${before} ${name} |` : `${before} | ${name}`
}

export function removeLastChord(text: string): string {
  const last = [...text.matchAll(WORDS)]
    .filter(([word]) => word !== '|' && word !== '-')
    .at(-1)
  // A dash right before it set it apart; one after another chord is its minor.
  return text
    .slice(0, last?.index ?? 0)
    .replace(/-$/, '')
    .replace(/(?:[\s|,;>–—→]|->|\s-)+$/, '')
}

// ——— Playing them in ———

// The chord being played: every key down since it began.
export type Capture = ReadonlySet<number>

export const NO_CAPTURE: Capture = new Set()

export interface CaptureStep {
  capture: Capture
  played: readonly number[] | null // a chord, the moment it is let go
}

// A chord is done when the first of its keys goes up, so one can be changed for
// the next without lifting the whole hand. The keys still down then belong to
// the next chord only if another joins them.
export function captureChord(
  capture: Capture,
  before: ReadonlySet<number>,
  held: ReadonlySet<number>,
): CaptureStep {
  if ([...held].some((note) => !before.has(note))) {
    return { capture: held, played: null }
  }
  const released = held.size < before.size
  return released && capture.size > 0
    ? { capture: NO_CAPTURE, played: [...capture] }
    : { capture, played: null }
}

// What to write for the keys played, or why nothing was. Inversions and
// doublings are the plain chord: the hand picks those, not the song.
export function nameChord(
  notes: readonly number[],
): { ok: true; name: string } | { ok: false; message: string } {
  const chord = identifyChord(notes)
  if (chord !== null) {
    return {
      ok: true,
      name: songChordLabel(spellRoot(chord.root), chord.type.id),
    }
  }
  const pcs = [...new Set([...notes].sort((a, b) => a - b).map(pitchClass))]
  const names = pcs.map((pc) => formatSpelling(spellRoot(pc))).join(' ')
  return {
    ok: false,
    message:
      pcs.length < 3
        ? `${names} alone isn’t a chord. Hold all of it, then let go.`
        : `${names} isn’t a chord the app knows, so nothing was added.`,
  }
}
