import {
  BUILT_IN_VOICING_LIBRARY,
  CHORD_TYPES,
  getChordType,
  getScaleShape,
  isScaleShapeId,
  isPatternRule,
  isScaleTypeId,
  type ChordTypeId,
  type Hand,
  type NoteSpelling,
  type PitchClass,
  type ScaleShapeId,
  type ScaleTypeId,
  type VoicingLibrary,
  type VoicingRule,
} from '../theory'

// A combo is the unit of generation and stats: one drillable thing
// (PIANO.md §5) — a (root, chord type, voicing rule) triple, or its scale
// counterpart (root, scale type, shape) (§3.6).
//
// `kind` is optional on the chord side so every chord combo — and every key
// and literal written before scales existed — stays as it was; absence means
// 'chord'.
//
// `ear` marks a chord dealt by ear (§6.7): heard rather than named, so it is
// a combo of its own beside the one played by name, as a hand is for a scale.
// `smooth` marks one asked in its nearest inversion (§6.10), a third.
//
// `hand` is the hand the player declared for it (§3.3), as a run's is. Absent
// is no hand said, as on every record from before chords had one.
//
// `rootName` is the name one deal asks the chord by, where it was drawn
// (§3.5). No part of the key: D♯ min and E♭ min are one record.
export interface ChordCombo {
  kind?: 'chord'
  root: PitchClass
  typeId: ChordTypeId
  voicingId: string
  ear?: true
  smooth?: true
  hand?: Hand
  rootName?: NoteSpelling
}

// `hand` is the hand the player declared for a run (§3.6) — declared, never
// checked, since MIDI can't see hands. A `block` shape is every note at once,
// which no one hand can hold, so it has none.
export interface ScaleCombo {
  kind: 'scale'
  root: PitchClass
  scaleTypeId: ScaleTypeId
  shapeId: ScaleShapeId
  hand: Hand | null
}

export type Combo = ChordCombo | ScaleCombo

export function isScaleCombo(combo: Combo): combo is ScaleCombo {
  return combo.kind === 'scale'
}

// The app's two halves (§7.1): Home switches between them, and the daily
// counters, active preset and best combo streak are kept per side (§8).
export type Side = 'chords' | 'scales'

// A stored key's side, read off its prefix — no parse, so a stale scale key
// still counts where it was played.
export function comboKeySide(key: string): Side {
  return key.startsWith('s:') ? 'scales' : 'chords'
}

// Where a day's results are counted (§8): each side's own, and chords and songs
// by ear and smooth changes apart from chords by name, since each measures
// something else.
export type StatBucket = Side | 'ear' | 'songsByEar' | 'smooth'

export function comboKeyBucket(key: string): StatBucket {
  if (isEarKey(key)) return 'ear'
  return isSmoothKey(key) ? 'smooth' : comboKeySide(key)
}

const EAR_PREFIX = 'e:'
const SMOOTH_PREFIX = 'n:'

export function isEarKey(key: string): boolean {
  return key.startsWith(EAR_PREFIX)
}

export function isSmoothKey(key: string): boolean {
  return key.startsWith(SMOOTH_PREFIX)
}

// The hand a shape is played with, given the one declared: a run takes it,
// `block` takes none (§3.6).
export function shapeHand(shapeId: ScaleShapeId, hand: Hand): Hand | null {
  return getScaleShape(shapeId).kind === 'run' ? hand : null
}

// What one hand can hold: five notes within an octave.
const HAND_NOTES = 5
const HAND_SPAN = 12

// The hand a chord is played with, given the one declared: none where the
// voicing takes two (§3.3) — a pattern, which already says who plays what, a
// spread wider than an octave, or a chord with more notes than fingers.
export function voicingHand(
  typeId: ChordTypeId,
  rule: VoicingRule,
  hand: Hand,
): Hand | null {
  if (isPatternRule(rule)) return null
  if (getChordType(typeId).intervals.length > HAND_NOTES) return null
  // Without octave doubles, a spread of an octave is wider than one.
  const span = (rule.span?.min ?? 0) + (rule.doubling === 'exact' ? 1 : 0)
  return span > HAND_SPAN ? null : hand
}

// The chords of a pool with the hand left out, each once: for a mode that asks
// for none (§6.7).
export function withoutHands(combos: readonly Combo[]): Combo[] {
  const byKey = new Map<string, Combo>()
  for (const combo of combos) {
    if (isScaleCombo(combo)) {
      byKey.set(comboKey(combo), combo)
      continue
    }
    const { hand: _hand, ...bare } = combo
    byKey.set(comboKey(bare), bare)
  }
  return [...byKey.values()]
}

// Scale keys carry a prefix so every chord key — and the stats persisted
// under it — is byte-identical to what it was before scales (§8). A
// right-hand run keeps the key every run had before hands were declared, so
// that history reads as the right hand's — the default hand it was played
// under; only a left-hand run adds a suffix.
export function comboKey(combo: Combo): string {
  if (isScaleCombo(combo)) {
    const base = `s:${combo.root}:${combo.scaleTypeId}:${combo.shapeId}`
    return combo.hand === 'lh' ? `${base}:lh` : base
  }
  // A prefix rather than a suffix: a voicing id may hold colons.
  const base = `${combo.root}:${combo.typeId}:${combo.voicingId}`
  if (combo.ear) return EAR_PREFIX + base
  if (combo.smooth) return SMOOTH_PREFIX + base
  // Likewise a hand; without one, the key is the one chords always had.
  return combo.hand ? `${combo.hand}:${base}` : base
}

const KNOWN_TYPE_IDS = new Set<string>(CHORD_TYPES.map((t) => t.id))

function parseRoot(part: string | undefined): PitchClass | null {
  if (!part) return null
  const root = Number(part)
  if (!Number.isInteger(root) || root < 0 || root > 11) return null
  return root
}

// Inverse of comboKey, for walking persisted stat records back into combos
// (the §7 History view is keyed by stored keys, not a live preset). Returns
// null for keys that don't name a known type/voicing/shape — stale keys from
// a removed chord or scale type, a deleted custom rule, or a hand-edited
// store must not crash a display path.
export function parseComboKey(
  key: string,
  voicings: VoicingLibrary = BUILT_IN_VOICING_LIBRARY,
): Combo | null {
  if (key.startsWith('s:')) {
    const [, rootPart, scaleTypeId, shapeId, handPart, ...rest] = key.split(':')
    const root = parseRoot(rootPart)
    if (
      root === null ||
      rest.length > 0 ||
      scaleTypeId === undefined ||
      shapeId === undefined ||
      !isScaleTypeId(scaleTypeId) ||
      !isScaleShapeId(shapeId)
    ) {
      return null
    }
    // Only a run takes a hand, and only the left hand is spelled out.
    const hand = shapeHand(shapeId, handPart === 'lh' ? 'lh' : 'rh')
    if (handPart !== undefined && (handPart !== 'lh' || hand === null)) {
      return null
    }
    return { kind: 'scale', root, scaleTypeId, shapeId, hand }
  }
  if (key.startsWith('rh:') || key.startsWith('lh:')) {
    const named = parseComboKey(key.slice(3), voicings)
    if (named === null) return null
    // Only a chord by name takes a hand this way.
    const combo = {
      ...named,
      hand: key.startsWith('lh:') ? 'lh' : 'rh',
    } as const
    return comboKey(combo) === key ? combo : null
  }
  const ear = isEarKey(key)
  const smooth = isSmoothKey(key)
  const prefix = ear ? EAR_PREFIX : smooth ? SMOOTH_PREFIX : ''
  const [rootPart, typeId, ...voicingParts] = key
    .slice(prefix.length)
    .split(':')
  const voicingId = voicingParts.join(':')
  const root = parseRoot(rootPart)
  if (root === null || !typeId || voicingId === '') return null
  if (!KNOWN_TYPE_IDS.has(typeId) || voicings.get(voicingId) === undefined) {
    return null
  }
  return {
    root,
    typeId: typeId as ChordTypeId,
    voicingId,
    ...(ear ? { ear } : {}),
    ...(smooth ? { smooth } : {}),
  }
}
