// What Reading says about a mistake (PIANO.md §6.8). A stray key is described
// by how far off it was read, never by naming the right note: that would answer
// the question the page is asking.

import {
  keySignatureAlterations,
  nearestNote,
  noteName,
  spellInKey,
  staffStep,
  type NoteSpelling,
  type Spot,
} from '../../theory'
import type { RhythmFault } from '../rhythm'

export function strayText(
  midi: number,
  spot: Spot,
  signature: NoteSpelling,
): string {
  const expected = nearestNote(midi, spot)?.note
  if (expected === undefined) return 'Not on the page'
  const semitones = midi - expected.midi
  const way = semitones > 0 ? 'high' : 'low'
  if (semitones === 0) return 'Already played' // another hand's note, repeated
  if (semitones % 12 === 0) {
    const octaves = Math.abs(semitones) / 12
    return octaves === 1
      ? `An octave too ${way}`
      : `${octaves} octaves too ${way}`
  }
  const steps = Math.abs(
    staffStep(spellInKey(midi, signature)) - staffStep(expected),
  )
  if (steps > 1) return `${steps} notes too ${way}`
  const own = keySignatureAlterations(signature).get(expected.letter) ?? 0
  if (Math.abs(semitones) === 1) {
    if (expected.accidental !== own) return 'Look at the accidental'
    // The same line or space, played as if the signature weren't there.
    if (own !== 0 && semitones === -own) return 'Look at the key signature'
  }
  return steps === 1 ? `One note too ${way}` : `Half a step too ${way}`
}

// "you played E", or "E, F" for more than one. With no key at all, to a beat,
// it was missed.
export function strayNames(
  wrong: readonly number[],
  signature: NoteSpelling,
): string {
  if (wrong.length === 0) return 'missed'
  const names = wrong.map((midi) => noteName(spellInKey(midi, signature)))
  return `you played ${[...new Set(names)].join(', ')}`
}

export function spotNames(spot: Spot): string {
  return [...spot.notes]
    .sort((a, b) => a.note.midi - b.note.midi)
    .map(({ note }) => noteName(note))
    .join(' ')
}

// "1 beat, not 2" where both are whole beats, else only which way it was out.
export function faultText(fault: RhythmFault, beat: number): string {
  if (fault.kind === 'early' || fault.kind === 'late') return fault.kind
  if (fault.kind === 'stop') return `stopped ${Math.round(fault.ms / 1000)} s`
  const written = fault.writtenTicks / beat
  const played = Math.round(fault.playedTicks / beat)
  if (Number.isInteger(written) && played >= 1 && played !== written) {
    return `${played} beat${played === 1 ? '' : 's'}, not ${written}`
  }
  return fault.kind === 'short' ? 'too short' : 'too long'
}
