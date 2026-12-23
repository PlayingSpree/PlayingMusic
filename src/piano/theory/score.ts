// Written music as plain data (PIANO.md §6.8): bars of notes on two staves, and
// the spots a player goes through. No drawing and no judging: whatever wrote
// the music (the page generator, an imported file) and whatever draws it, the
// follower and the grading read only this.

import { MIDDLE_C, pitchClass } from './notes'
import type { Hand } from './scaleTypes'
import {
  formatSpelling,
  keySignatureAlterations,
  spellMidiNote,
  type Letter,
  type NoteSpelling,
  type SpelledNote,
} from './spelling'
import type { StaffNote } from './staff'

// Ticks in a quarter note: divides into sixteenths, dotted eighths and
// triplets without fractions.
export const QUARTER = 12

export interface TimeSignature {
  beats: number // the top figure
  beatValue: 4 | 8 // the bottom one
}

export function barTicks({ beats, beatValue }: TimeSignature): number {
  return (beats * QUARTER * 4) / beatValue
}

// The beat a player counts: a dotted quarter in 6/8, else the bottom figure's.
export function beatTicks(time: TimeSignature): number {
  const unit = (QUARTER * 4) / time.beatValue
  return time.beatValue === 8 && time.beats % 3 === 0 ? unit * 3 : unit
}

// One note, chord or rest in one hand; no notes is a rest.
export interface ScoreEvent {
  ticks: number
  notes: readonly SpelledNote[] // low to high
}

export type ScoreBar = Readonly<Record<Hand, readonly ScoreEvent[]>>

export interface Score {
  // The major tonic whose signature is drawn, the relative major's in minor.
  signature: NoteSpelling
  time: TimeSignature
  bars: readonly ScoreBar[]
}

export const HANDS: readonly Hand[] = ['rh', 'lh']

export interface SpotNote {
  note: SpelledNote
  hand: Hand
  event: number // its place in that hand's bar
}

// Everything that starts at one moment, in either hand: what the player plays
// together, and what the band marks.
export interface Spot {
  bar: number
  at: number // ticks from the start of the score
  notes: readonly SpotNote[]
}

export function spotsOf(score: Score): Spot[] {
  const length = barTicks(score.time)
  const byTime = new Map<number, { bar: number; notes: SpotNote[] }>()
  score.bars.forEach((bar, barIndex) => {
    for (const hand of HANDS) {
      let at = barIndex * length
      bar[hand].forEach((event, index) => {
        if (event.notes.length > 0) {
          const spot = byTime.get(at) ?? { bar: barIndex, notes: [] }
          for (const note of event.notes) {
            spot.notes.push({ note, hand, event: index })
          }
          byTime.set(at, spot)
        }
        at += event.ticks
      })
    }
  })
  return [...byTime.entries()]
    .sort(([a], [b]) => a - b)
    .map(([at, spot]) => ({ at, ...spot }))
}

export function scoreTicks(score: Score): number {
  return score.bars.length * barTicks(score.time)
}

const LETTER_STEPS: Record<Letter, number> = {
  C: 0,
  D: 1,
  E: 2,
  F: 3,
  G: 4,
  A: 5,
  B: 6,
}

// A note's height on the page, in lines and spaces: middle C is 28.
export function staffStep(note: SpelledNote): number {
  return note.octave * 7 + LETTER_STEPS[note.letter]
}

// "F♯", as a name on its own.
export function noteName(note: NoteSpelling): string {
  return formatSpelling(note)
}

// How a key someone pressed reads in this score: as its key signature spells
// it, else as the sharp or flat the signature leans to.
export function spellInKey(midi: number, signature: NoteSpelling): SpelledNote {
  const alterations = keySignatureAlterations(signature)
  const spelled = [...alterations].map(([letter, accidental]) =>
    spelling(letter, accidental),
  )
  const pc = pitchClass(midi)
  const own = spelled.find((s) => s.pc === pc)
  if (own !== undefined) return spellMidiNote(midi, own)
  const natural = spelled
    .map((s) => spelling(s.letter, 0))
    .find((s) => s.pc === pc)
  if (natural !== undefined) return spellMidiNote(midi, natural)
  const flats = [...alterations.values()].some((a) => a < 0)
  const accidental = flats ? -1 : 1
  const altered = spelled
    .map((s) => spelling(s.letter, accidental))
    .find((s) => s.pc === pc)
  if (altered === undefined) throw new Error(`No spelling for ${midi}`)
  return spellMidiNote(midi, altered)
}

const LETTER_PCS: Record<Letter, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
}

function spelling(letter: Letter, accidental: number): NoteSpelling {
  return {
    letter,
    accidental,
    pc: pitchClass(LETTER_PCS[letter] + accidental),
  }
}

const GLYPHS: Record<number, StaffNote['accidental']> = {
  [-2]: 'bb',
  [-1]: 'b',
  0: 'n',
  1: '#',
  2: '##',
}

// The accidental drawn before each note of one hand's bar, event by event: only
// what the signature and the bar so far don't already say. An accidental lasts
// to the bar line, on its own line or space.
export function barAccidentals(
  events: readonly ScoreEvent[],
  signature: NoteSpelling,
): StaffNote['accidental'][][] {
  const alterations = keySignatureAlterations(signature)
  const inForce = new Map<number, number>()
  return events.map((event) =>
    event.notes.map((note) => {
      const step = staffStep(note)
      const now = inForce.get(step) ?? alterations.get(note.letter) ?? 0
      if (note.accidental === now) return null
      inForce.set(step, note.accidental)
      return GLYPHS[note.accidental] ?? null
    }),
  )
}

// Which staff a stray key is drawn on: the one its nearest expected note is on.
export function strayHand(midi: number, spot: Spot): Hand {
  const nearest = nearestNote(midi, spot)
  return nearest?.hand ?? (midi < MIDDLE_C ? 'lh' : 'rh')
}

export function nearestNote(midi: number, spot: Spot): SpotNote | null {
  let best: SpotNote | null = null
  for (const entry of spot.notes) {
    if (
      best === null ||
      Math.abs(entry.note.midi - midi) < Math.abs(best.note.midi - midi)
    ) {
      best = entry
    }
  }
  return best
}
