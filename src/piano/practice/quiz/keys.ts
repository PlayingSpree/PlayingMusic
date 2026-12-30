// Theory's key signatures (PIANO.md §6.12): the 15 that are written, each asked
// for its major and its minor key.

import {
  formatSpelling,
  LETTERS,
  pitchClass,
  spellChordTone,
  spellSignatureTonic,
} from '../../theory'
import type { QuizItem, Topic } from './quiz'

// The order sharps are written in; flats go the other way.
const SHARPS = 'FCGDAEB'

const lastSharp = (fifths: number) => `${SHARPS[fifths - 1] ?? ''}♯`

function majorRule(fifths: number): string {
  if (fifths === 0) return 'No sharps and no flats.'
  if (fifths > 0) {
    return `The last sharp is ${lastSharp(fifths)}. The key is a half step up.`
  }
  return fifths === -1
    ? 'One flat is the one to know by heart.'
    : 'Flats: the one before the last names the key.'
}

// The home chord, with its root between G3 and F♯4.
const LOWEST = 55
const homeChord = (root: number, third: number) => {
  const bass = LOWEST + pitchClass(root - LOWEST)
  return [bass, bass + third, bass + 7]
}

function majorKey(fifths: number): QuizItem {
  const tonic = spellSignatureTonic(fifths)
  const answer = formatSpelling(tonic)
  return {
    id: `major:${fifths}`,
    ask: 'Which major key?',
    answer,
    name: `${answer} major`,
    short: answer,
    rule: majorRule(fifths),
    sound: homeChord(tonic.pc, 4),
    fifths,
  }
}

function minorKey(fifths: number): QuizItem {
  const major = spellSignatureTonic(fifths)
  const tonic = spellChordTone(major, { semitones: 9, degree: 6 })
  const answer = formatSpelling(tonic)
  return {
    id: `minor:${fifths}`,
    ask: 'Which minor key?',
    answer,
    name: `${answer} minor`,
    short: `${answer}m`,
    rule: `The major key is ${formatSpelling(major)}. Its minor is 3 half steps below.`,
    sound: homeChord(tonic.pc, 3),
    fifths,
  }
}

// The common keys first: major up to four sharps or flats, minor up to four,
// then the rest of both.
const COMMON = [0, 1, -1, 2, -2, 3, -3, 4, -4]
const RARE = [5, -5, 6, -6, 7, -7]

const items: readonly QuizItem[] = [
  ...COMMON.map(majorKey),
  ...COMMON.map(minorKey),
  ...RARE.flatMap((fifths) => [majorKey(fifths), minorKey(fifths)]),
]

// Sharps over plain letters over flats, with gaps where no key has the name.
const names = new Set(items.map(({ answer }) => answer))
const pad = ['♯', '', '♭'].flatMap((mark) =>
  LETTERS.map((letter) => `${letter}${mark}`).map((name) =>
    names.has(name) ? name : null,
  ),
)

export const KEY_SIGNATURES: Topic = {
  id: 'keys',
  name: 'Key signatures',
  pad,
  columns: LETTERS.length,
  items,
}
