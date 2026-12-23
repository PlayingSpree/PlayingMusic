// The sounds Ear teaches (PIANO.md §6.7): a session's chord types played once
// on one bass before it starts, and how each was heard afterwards. Pure TS.

import {
  chordPitchClasses,
  CHORD_TYPES,
  getChordType,
  identifyChord,
  pitchClass,
  type Chord,
  type ChordTypeId,
  type PitchClass,
  type VoicingLibrary,
} from '../theory'
import { isScaleCombo, parseComboKey, type ChordCombo } from './combos'
import { hear, type EarPrompt } from './ear'
import type { SessionEvent } from './session'
import { gradeScaleOf, recentHistoryOf, type ComboRow } from './stats'

// The gap between the Ready? panel opening and its first chord, and from one
// chord to the next.
export const EAR_PREVIEW_LEAD_MS = 500
export const EAR_PREVIEW_STEP_MS = 2_200

// How many mixed-up pairs the Report names (§7.4).
export const MIX_UPS_SHOWN = 3

// A chord type as heard over its bass. An inversion is a sound of its own:
// the same type stands differently on that note. Spread and doubling aren't.
export interface EarSoundKind {
  typeId: ChordTypeId
  // Which chord tone is at the bottom; 0 is the root.
  inversion: number
}

function kindOver({ root, type }: Chord, bass: PitchClass): EarSoundKind {
  const tone = chordPitchClasses({ root, type }).indexOf(bass)
  // A pattern may put a scale step at the bottom, which is no inversion.
  return { typeId: type.id, inversion: Math.max(0, tone) }
}

const noteSet = (pcs: readonly PitchClass[]) =>
  [...new Set(pcs)].sort((a, b) => a - b).join(' ')

const TYPE_ORDER = new Map(CHORD_TYPES.map(({ id }, index) => [id, index]))

function compareKinds(a: EarSoundKind, b: EarSoundKind): number {
  const order = ({ typeId }: EarSoundKind) => TYPE_ORDER.get(typeId) ?? 0
  return order(a) - order(b) || a.inversion - b.inversion
}

const kindKey = ({ typeId, inversion }: EarSoundKind) =>
  `${typeId}:${inversion}`

// "1st inversion", or null in root position.
export function inversionName(inversion: number): string | null {
  if (inversion === 0) return null
  const ordinals = ['1st', '2nd', '3rd']
  return `${ordinals[inversion - 1] ?? `${inversion}th`} inversion`
}

// "min7", "maj 1st inversion".
export function soundLabel({ typeId, inversion }: EarSoundKind): string {
  const name = inversionName(inversion)
  return name === null ? typeId : `${typeId} ${name}`
}

// ---- before the session ---------------------------------------------------

// Each sound among these combos once, all moved onto one bass note: the one
// most of them already share, the lowest on a tie.
export function soundsOnOneBass(
  combos: readonly ChordCombo[],
  voicings: VoicingLibrary,
): { combo: ChordCombo; kind: EarSoundKind }[] {
  const sounds = new Map<
    string,
    { combo: ChordCombo; kind: EarSoundKind; bass: PitchClass }
  >()
  const kindsOn = new Map<PitchClass, Set<string>>()
  for (const { combo, bass } of combos.flatMap((c) => hear(c, voicings))) {
    const chord = { root: combo.root, type: getChordType(combo.typeId) }
    const kind = kindOver(chord, bass)
    const key = kindKey(kind)
    if (!sounds.has(key)) sounds.set(key, { combo, kind, bass })
    kindsOn.set(bass, (kindsOn.get(bass) ?? new Set()).add(key))
  }
  const [shared] = [...kindsOn].sort(
    ([a, onA], [b, onB]) => onB.size - onA.size || a - b,
  )
  if (shared === undefined) return []
  return [...sounds.values()]
    .sort((a, b) => compareKinds(a.kind, b.kind))
    .map(({ combo, kind, bass }) => ({
      combo: { ...combo, root: pitchClass(combo.root + shared[0] - bass) },
      kind,
    }))
}

// One chord of the Ready? panel.
export interface EarSample {
  name: string
  // "1st inversion", or null in root position.
  inversion: string | null
  notes: readonly number[]
}

// ---- mixed up -------------------------------------------------------------

export interface MixUp {
  hidden: EarSoundKind
  played: EarSoundKind
}

// What a wrong answer took the hidden chord for, or null when it says nothing
// about hearing: no chord the app knows, the wrong note at the bottom of it,
// or the right notes voiced against the rule. A pattern's own notes are right
// too, and may spell another chord: a C maj of C G C D G is C sus2.
export function mixUpOf(
  held: ReadonlySet<number>,
  { chord, ear, example }: EarPrompt,
): MixUp | null {
  const played = identifyChord(held)
  if (played === null) return null
  const bass = pitchClass(Math.min(...held))
  if (bass !== ear.bass.pc) return null
  const tones = noteSet(chordPitchClasses(played))
  const right = [chordPitchClasses(chord), example.map(pitchClass)]
  if (right.some((pcs) => noteSet(pcs) === tones)) return null
  return { hidden: kindOver(chord, bass), played: kindOver(played, bass) }
}

// Over one bass a chord can have two names: C E G A is C maj6, and A min7 in
// its 1st inversion. The chord played goes by the one the session deals, if
// it deals either, so it reads as the Ready? panel named it.
export function asDealt(
  mixUp: MixUp,
  combos: readonly ChordCombo[],
  voicings: VoicingLibrary,
): MixUp {
  const same = soundsOnOneBass(combos, voicings)
    .map(({ kind }) => kind)
    .filter((kind) => overBass(kind) === overBass(mixUp.played))
  const own = same.find((kind) => kindKey(kind) === kindKey(mixUp.played))
  return { ...mixUp, played: own ?? same[0] ?? mixUp.played }
}

// A kind's notes counted from its bass, the same under either name.
function overBass({ typeId, inversion }: EarSoundKind): string {
  const { intervals } = getChordType(typeId)
  const bass = intervals[inversion]?.semitones ?? 0
  return noteSet(intervals.map(({ semitones }) => pitchClass(semitones - bass)))
}

export interface MixedUpPair {
  a: EarSoundKind
  b: EarSoundKind
  count: number
}

// The pairs mixed up most, counted both ways round: min7 taken for dom7 and
// dom7 for min7 are one confusion. A tie goes to the more recent.
export function topMixUps(
  log: readonly MixUp[],
  shown: number = MIX_UPS_SHOWN,
): MixedUpPair[] {
  const pairs = new Map<string, MixedUpPair & { last: number }>()
  log.forEach(({ hidden, played }, last) => {
    const swap = compareKinds(hidden, played) > 0
    const [a, b] = swap ? [played, hidden] : [hidden, played]
    const key = `${kindKey(a)}|${kindKey(b)}`
    pairs.set(key, { a, b, count: (pairs.get(key)?.count ?? 0) + 1, last })
  })
  return [...pairs.values()]
    .sort((x, y) => y.count - x.count || y.last - x.last)
    .slice(0, shown)
    .map(({ a, b, count }) => ({ a, b, count }))
}

// ---- heard first try ------------------------------------------------------

// How often one sound was told on the first try.
export interface HeardSound {
  kind: EarSoundKind
  firstTry: number
  total: number
}

function tally(
  reps: readonly { combo: ChordCombo; firstTry: number; total: number }[],
  voicings: VoicingLibrary,
): HeardSound[] {
  const heard = new Map<string, HeardSound>()
  for (const { combo, firstTry, total } of reps) {
    for (const { bass } of hear(combo, voicings)) {
      const chord = { root: combo.root, type: getChordType(combo.typeId) }
      const kind = kindOver(chord, bass)
      const sum = heard.get(kindKey(kind)) ?? { kind, firstTry: 0, total: 0 }
      heard.set(kindKey(kind), {
        kind,
        firstTry: sum.firstTry + firstTry,
        total: sum.total + total,
      })
    }
  }
  return [...heard.values()].sort((a, b) => compareKinds(a.kind, b.kind))
}

// By sound over a session's prompts, for its Report (§7.4).
export function heardInSession(
  events: readonly SessionEvent[],
  voicings: VoicingLibrary,
): HeardSound[] {
  const reps = events.flatMap(({ key, outcome }) => {
    const combo = parseComboKey(key, voicings)
    if (combo === null || isScaleCombo(combo) || !combo.ear) return []
    return [{ combo, firstTry: outcome === 'first-try' ? 1 : 0, total: 1 }]
  })
  return tally(reps, voicings)
}

// By sound over the recent reps of every chord heard, for Progress (§7.5).
export function heardLately(
  rows: readonly ComboRow[],
  voicings: VoicingLibrary,
): HeardSound[] {
  const reps = rows.flatMap(({ key, combo, record }) => {
    if (isScaleCombo(combo) || !combo.ear) return []
    const recent = recentHistoryOf(record, gradeScaleOf(key))
    if (recent === null) return []
    const { total, misses } = recent
    return [{ combo, firstTry: total - misses, total }]
  })
  return tally(reps, voicings)
}
