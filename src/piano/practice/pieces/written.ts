// A piece as its page has it: every note, in page order, with nothing left out.
// Whoever draws the score fills this in (components/engrave.ts). Not
// theory/score.ts's Score, which is Reading's own: one key, one meter, equal
// bars. Pure.

export interface WrittenNote {
  bar: number // its place in the piece, from 0
  // When it starts and how long it sounds with its ties, in whole notes from
  // the start of the piece. A bar repeated is there once.
  at: number
  length: number
  midi: number
  step: number // its height in lines and spaces, as theory's staffStep
  part: number // which instrument
  staff: number // of that instrument, from the top
  // A tied note's later halves are 'tied': they are already sounding.
  kind: 'note' | 'grace' | 'tied'
  // Tied into from no note of the page: the first of a second ending, tied from
  // the bar before the first. Down the page it is struck; see repeats.ts.
  tiedIn?: true
  // A trill and its like (turns, mordents) touch the keys around the note, a
  // tremolo the note again.
  ornament: 'trill' | 'tremolo' | null
  rolled: boolean
  // The finger number the file has at it, as it is written there.
  finger?: string
  // Where repeats are played out (repeats.ts): the note on the page.
  page?: WrittenNote
}

export interface WrittenBar {
  at: number // in whole notes, as a note's
  tempo: number // quarters a minute as it starts; 0 where the file has none
  // It says that tempo itself, rather than going on in the last one's.
  marked?: true
  // Where it changes on the way.
  tempos?: readonly { at: number; tempo: number }[]
  length?: number // in whole notes; a pickup's is less than its meter's
  // 4 beats of a unit of 4, or 8 of 8 in groups of 3, 3 and 2.
  meter?: { beats: number; unit: number; groups?: readonly number[] }
  // Where repeats are played out: how far into its meter the bar begins.
  upbeat?: number
  // The notes and rests in it with a fermata, in any part, as long as written.
  fermatas?: readonly { at: number; length: number }[]
  fifths: number // the key signature: sharps, or flats below 0
  // As printed, where the file counts its bars in a way of its own: a pickup is
  // often bar 0.
  number?: number
}

// The bars' printed numbers from those the file gives, undefined for a bar left
// out of the count. Such a one goes by the bar before it, as the second half of a
// bar split by a repeat does. Null where they don't count up: a file may number a
// second movement from 1 again, or every bar the same.
export function printedNumbers(
  given: readonly (number | undefined)[],
): number[] | null {
  const own = given.filter((number) => number !== undefined)
  const [first] = own
  const countsUp = own.every(
    (number, i) =>
      Number.isInteger(number) &&
      number >= (own[i - 1] ?? 0) &&
      number !== own[i - 2],
  )
  if (first === undefined || !countsUp) return null
  let last = Math.max(0, first - 1)
  return given.map((number) => (last = number ?? last))
}

// A tempo direction as the library reads it.
export interface TempoDirection {
  at: number
  mark: number | null // a metronome mark's, in quarters a minute
  // Tempo words' (Allegro), and the one the library makes up for them where the
  // file gives none. Both null: a tempo that is only heard, or other words.
  words: { tempo: number; usual: number } | null
  onlyHeard: boolean
}

// The tempo changes in a bar. `heard` is the last tempo the file gives in it, or
// before it; for all but the last direction only its own tempo tells.
export function tempoChanges(
  directions: readonly TempoDirection[],
  heard: number,
): { at: number; tempo: number; marked: boolean }[] {
  return directions.flatMap(({ at, mark, words, onlyHeard }, i) => {
    const isLast = i === directions.length - 1
    const said =
      words &&
      (words.tempo !== words.usual || (isLast && words.tempo === heard))
        ? words.tempo
        : null
    const tempo = mark ?? (isLast ? heard : (said ?? 0))
    const marked = mark !== null || said !== null || onlyHeard
    return tempo > 0 ? [{ at, tempo, marked }] : []
  })
}

export const barNumber = (bars: readonly WrittenBar[], bar: number): number =>
  bars[bar]?.number ?? bar + 1

export interface WrittenPart {
  name: string
  staves: number
}

export interface WrittenPiece {
  notes: readonly WrittenNote[]
  bars: readonly WrittenBar[]
  parts: readonly WrittenPart[]
  // The bars as they are played, where the score has repeats.
  order?: readonly number[]
}

// The part most likely the piano's: called one, else the first on two staves.
export function likelyPiano(parts: readonly WrittenPart[]): number {
  const named = parts.findIndex(({ name }) => /piano|klavier/i.test(name))
  if (named >= 0) return named
  return Math.max(
    0,
    parts.findIndex(({ staves }) => staves > 1),
  )
}
