// Chords by ear (PIANO.md §6.7): which chords can be dealt by ear, what an ear
// prompt adds to a chord prompt, how the hidden chord sounds, and what counts
// as playing it back. Pure TS; earLifecycle.ts drives an attempt with these.

import {
  chordDisplayName,
  formatSpelling,
  getChordType,
  identifyChord,
  isPatternRule,
  matches,
  pitchClass,
  realizeVoicing,
  spellRoot,
  type NoteSpelling,
  type PitchClass,
  type VoicingLibrary,
  type VoicingRule,
} from '../theory'
import { isScaleCombo, type ChordCombo, type Combo } from './combos'
import { computeHint, type Hint } from './hints'
import { poolChordKey } from './progress'
import type { ChordPrompt } from './prompts'
import type { PracticeSettings } from './settings'

// How long the bass sounds alone before the chord joins it.
export const EAR_BASS_MS = 500
const EAR_CHORD_MS = 1_800
// With nothing played for this long after the chord, it sounds again.
export const EAR_REPEAT_MS = 4_000
// How many times it does so to an empty room before waiting for a key.
export const EAR_MAX_REPEATS = 8
// The name and keys show from this miss on: one earlier than by name
// (§6.4), as there is no wrong-key mark to work from.
export const EAR_REVEAL_AFTER_MISSES = 2
// Keys struck together still arrive one by one, so a match stands only once
// no further key joins it: C7 passes through C maj on its way down.
export const EAR_SETTLE_MS = 60

// The octave every ear chord's bass sits in, C3–B3. One place per bass note,
// so the height never tells the chords on it apart.
const BASS_OCTAVE = 48

// ---- which chords ---------------------------------------------------------

export interface EarOffer {
  // What Ear deals, marked as heard. Empty when it can't run.
  combos: readonly ChordCombo[]
  // Distinct chords among them.
  chords: number
  // The bass notes they share, from C up.
  basses: readonly PitchClass[]
  // Why there is nothing to deal: the preset never has two chords on one bass
  // note, or too few of its chords are passed yet.
  blocked: 'one-per-bass' | 'not-passed' | null
}

export interface Heard {
  combo: ChordCombo
  bass: PitchClass
  // The pitch classes heard, order aside. Two chords with the same ones on
  // the same bass (C6, and Am7 in first inversion) are one sound.
  sound: string
}

// How a combo sounds, or nothing when it can't be voiced.
export function hear(combo: ChordCombo, voicings: VoicingLibrary): Heard[] {
  const rule = voicings.get(combo.voicingId)
  if (rule === undefined) return []
  const notes = realizeVoicing(
    { root: combo.root, type: getChordType(combo.typeId) },
    rule,
  )
  if (notes === null) return []
  const pcs = [...new Set(notes.map(pitchClass))].sort((a, b) => a - b)
  return [{ combo, bass: pitchClass(Math.min(...notes)), sound: pcs.join(' ') }]
}

// The bass is named, so a chord alone on its bass needs no listening: only
// those with another sound beside them on the same bass are kept.
function withCompany(heard: readonly Heard[]): Heard[] {
  const sounds = new Map<PitchClass, Set<string>>()
  for (const { bass, sound } of heard) {
    sounds.set(bass, (sounds.get(bass) ?? new Set()).add(sound))
  }
  return heard.filter(({ bass }) => (sounds.get(bass)?.size ?? 0) > 1)
}

// What Ear can deal from a preset's combos, given its passed chords
// (poolChordKeys, set-aside ones left out).
export function earOffer(
  combos: readonly Combo[],
  passed: ReadonlySet<string>,
  voicings: VoicingLibrary,
): EarOffer {
  const heard = combos.flatMap((combo) =>
    isScaleCombo(combo) ? [] : hear(combo, voicings),
  )
  const dealt = withCompany(
    heard.filter(({ combo }) => passed.has(poolChordKey(combo))),
  )
  return {
    combos: dealt.map(({ combo }) => ({ ...combo, ear: true as const })),
    chords: new Set(dealt.map(({ combo }) => poolChordKey(combo))).size,
    basses: [...new Set(dealt.map(({ bass }) => bass))].sort((a, b) => a - b),
    blocked:
      dealt.length > 0
        ? null
        : withCompany(heard).length > 0
          ? 'not-passed'
          : 'one-per-bass',
  }
}

// ---- the prompt -----------------------------------------------------------

// What an ear prompt shows in place of the chord's name.
export interface EarPart {
  bass: NoteSpelling
  // Does the voicing need saying before the answer? A rule that only fixes
  // the bass doesn't: the bass is given, and "1st inversion" on E names the
  // root. One that asks for more than that can't be heard out of the chord.
  voicingShown: boolean
}

export type EarPrompt = ChordPrompt & { ear: EarPart }

export function isEarPrompt(prompt: { kind: string }): prompt is EarPrompt {
  return prompt.kind === 'chord' && 'ear' in prompt
}

// The same chord asked by ear: its bass note given, and its example — what is
// played, and shown once revealed — moved to that bass note's one octave.
// `spell` names a key one way whatever chord is on it, so the spelling
// doesn't tell C♯ maj from C♯ min either.
export function byEar(
  prompt: ChordPrompt,
  spell: (pc: PitchClass) => NoteSpelling = spellRoot,
): EarPrompt {
  const low = Math.min(...prompt.example)
  const shift = BASS_OCTAVE + pitchClass(low) - low
  return {
    ...prompt,
    example: prompt.example.map((note) => note + shift),
    ear: {
      bass: spell(pitchClass(low)),
      voicingShown: asksMoreThanBass(prompt.voicing),
    },
  }
}

function asksMoreThanBass(rule: VoicingRule): boolean {
  return (
    isPatternRule(rule) || rule.span !== undefined || rule.doubling === 'exact'
  )
}

// Is the chord's name on screen yet? With its ✔, or from the reveal on.
export function earNameShown(phase: string, missCount: number): boolean {
  return phase === 'advancing' || missCount >= EAR_REVEAL_AFTER_MISSES
}

// ---- the sound ------------------------------------------------------------

export interface EarSound {
  notes: readonly number[]
  // The bass alone first, as a prompt opens; not when the chord comes back
  // after a wrong answer.
  bassFirst: boolean
}

export function earNotes({
  notes,
  bassFirst,
}: EarSound): { midi: number; atMs: number; durationMs: number }[] {
  const atMs = bassFirst ? EAR_BASS_MS : 0
  const chord = notes.map((midi) => ({ midi, atMs, durationMs: EAR_CHORD_MS }))
  return bassFirst
    ? [{ midi: Math.min(...notes), atMs: 0, durationMs: EAR_BASS_MS }, ...chord]
    : chord
}

// ---- the answer -----------------------------------------------------------

// An extra note makes another chord, which is the very thing being asked, so
// it is never let through here whatever Strict extra notes says.
function earSettings(settings: PracticeSettings): PracticeSettings {
  return { ...settings, strictExtraNotes: true }
}

// Right is the given bass at the bottom and the rule satisfied above it.
// Without the bass, C6 and Am7 would answer for each other.
export function earMatches(
  held: ReadonlySet<number>,
  prompt: EarPrompt,
  settings: PracticeSettings,
): boolean {
  return (
    onBass(held, prompt) &&
    matches(held, prompt.chord, prompt.voicing, earSettings(settings))
  )
}

function onBass(held: ReadonlySet<number>, { ear }: EarPrompt): boolean {
  return held.size > 0 && pitchClass(Math.min(...held)) === ear.bass.pc
}

// What a wrong chord gets told: what was played, never which key was wrong,
// and from the second miss the answer beside it.
export function earHint(
  missCount: number,
  held: ReadonlySet<number>,
  prompt: EarPrompt,
  settings: PracticeSettings,
): Hint {
  const name = playedName(held, prompt)
  if (missCount >= EAR_REVEAL_AFTER_MISSES) {
    return {
      kind: 'reveal',
      notes: [...prompt.example],
      ...(name === null ? {} : { played: name }),
    }
  }
  // The right chord voiced wrong: naming it would read as a contradiction,
  // so the rule it failed is named instead.
  const played = identifyChord(held)
  if (
    played !== null &&
    onBass(held, prompt) &&
    played.root === prompt.chord.root &&
    played.type.id === prompt.chord.type.id
  ) {
    return computeHint(1, held, prompt, earSettings(settings))
  }
  return { kind: 'played', name }
}

// "C7", or "C7 over E" with the wrong note at the bottom.
function playedName(
  held: ReadonlySet<number>,
  { ear }: EarPrompt,
): string | null {
  const chord = identifyChord(held)
  if (chord === null) return null
  const spell = (pc: PitchClass) =>
    pc === ear.bass.pc ? ear.bass : spellRoot(pc)
  const name = chordDisplayName(chord, spell(chord.root))
  const low = pitchClass(Math.min(...held))
  return low === chord.root
    ? name
    : `${name} over ${formatSpelling(spell(low))}`
}
