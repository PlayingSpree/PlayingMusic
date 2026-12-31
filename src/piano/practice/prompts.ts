import {
  BUILT_IN_VOICING_LIBRARY,
  chordDisplayName,
  getChordType,
  getScaleShape,
  getScaleType,
  realizeScale,
  realizeVoicing,
  scaleDisplayName,
  spellRoot,
  spellScaleTonic,
  type Chord,
  type Hand,
  type NoteSpelling,
  type Scale,
  type ScaleShape,
  type VoicingLibrary,
  type VoicingRule,
} from '../theory'
import type { EarPart } from './ear'
import type { SmoothPart } from './smooth'
import {
  isScaleCombo,
  type ChordCombo,
  type Combo,
  type ScaleCombo,
} from './combos'

// What the user is asked to play (PIANO.md §3.4). The name is the prompt;
// `example` is one concrete voicing for the staff/hint reveal — illustrative
// only, matching is always against the rule.
export interface ChordPrompt {
  kind: 'chord'
  chord: Chord
  voicing: VoicingRule
  displayName: string
  // How this prompt spells its root — diatonic presets spell from the key
  // (§3.5); the Phase 8 staff derives chord-tone spellings from this.
  rootSpelling: NoteSpelling
  // The major tonic whose signature the staff can show, when the chord is
  // played in a key (§6.5); otherwise it is the root's own (§3.5).
  signatureTonic?: NoteSpelling
  example: number[]
  // The hand it is asked of, where the player named one (§3.3).
  hand?: Hand
  // Set when the chord is asked by ear (§6.7).
  ear?: EarPart
  // Set when it is asked from the shape just played (§6.10).
  smooth?: SmoothPart
}

// A scale prompt (§3.6): the scale, the shape it is played in, the hand a run
// is declared for (null for `block`), and the same name / example pair — the
// example being the full run from a root near middle C (for `block`, the one
// octave).
export interface ScalePrompt {
  kind: 'scale'
  scale: Scale
  shape: ScaleShape
  hand: Hand | null
  displayName: string
  rootSpelling: NoteSpelling
  example: number[]
}

export type Prompt = ChordPrompt | ScalePrompt

export function createPrompt(
  combo: ChordCombo,
  rootSpelling?: NoteSpelling,
  voicings?: VoicingLibrary,
): ChordPrompt
export function createPrompt(
  combo: ScaleCombo,
  rootSpelling?: NoteSpelling,
  voicings?: VoicingLibrary,
): ScalePrompt
export function createPrompt(
  combo: Combo,
  rootSpelling?: NoteSpelling,
  voicings?: VoicingLibrary,
): Prompt
export function createPrompt(
  combo: Combo,
  rootSpelling?: NoteSpelling,
  voicings: VoicingLibrary = BUILT_IN_VOICING_LIBRARY,
): Prompt {
  if (isScaleCombo(combo)) return createScalePrompt(combo)
  const chord: Chord = { root: combo.root, type: getChordType(combo.typeId) }
  const voicing = voicings.get(combo.voicingId)
  if (voicing === undefined) {
    throw new Error(`Unknown voicing rule: ${combo.voicingId}`)
  }
  const example = realizeVoicing(chord, voicing)
  if (example === null) {
    // Unsatisfiable combos are filtered out during preset expansion
    // (PIANO.md §4); reaching this is a programming error.
    throw new Error(
      `Unsatisfiable combo: ${chordDisplayName(chord)} × ${voicing.id}`,
    )
  }
  const spelling = rootSpelling ?? spellRoot(combo.root)
  return {
    kind: 'chord',
    chord,
    voicing,
    displayName: chordDisplayName(chord, spelling),
    rootSpelling: spelling,
    example,
    ...(combo.hand === undefined ? {} : { hand: combo.hand }),
  }
}

// A scale spells itself — by degree, from its own key (§3.6) — so no pool
// spelling applies.
function createScalePrompt(combo: ScaleCombo): ScalePrompt {
  const scale = scaleOf(combo)
  const shape = getScaleShape(combo.shapeId)
  return {
    kind: 'scale',
    scale,
    shape,
    hand: combo.hand,
    displayName: scaleDisplayName(scale),
    rootSpelling: spellScaleTonic(scale),
    example: realizeScale(scale, shape),
  }
}

function scaleOf(combo: ScaleCombo): Scale {
  return { root: combo.root, type: getScaleType(combo.scaleTypeId) }
}

// How a hand reads wherever a combo is labelled (§7.3).
export function handLabel(hand: Hand): string {
  return hand.toUpperCase()
}

// Compact display label for a combo outside a live prompt (stats bar, the
// Phase 7 review lists): the name plus the voicing or shape — omitted for
// the `any` rule and the `up-1` shape, same as the prompt area (§7.3) — and
// the hand of a run, or of a chord asked for one, which is never omitted: it
// is half of what was drilled.
export function comboLabel(
  combo: Combo,
  rootSpelling?: NoteSpelling,
  voicings: VoicingLibrary = BUILT_IN_VOICING_LIBRARY,
): string {
  const { name, tags } = comboLabelParts(combo, rootSpelling, voicings)
  if (tags.length === 0) return name
  return `${name} — ${tags.map(({ label }) => label).join(' · ')}`
}

// What a label says after the name: a voicing, a shape or a hand, by its id.
export interface ComboTag {
  id: string
  label: string
}

const handTag = (hand: Hand): ComboTag => ({ id: hand, label: handLabel(hand) })

// The label's two halves, for displays that set them apart (the §7.3
// upcoming preview stacks the tags under the name): a voicing or shape the
// label omits has none.
export function comboLabelParts(
  combo: Combo,
  rootSpelling?: NoteSpelling,
  voicings: VoicingLibrary = BUILT_IN_VOICING_LIBRARY,
): { name: string; tags: readonly ComboTag[] } {
  if (isScaleCombo(combo)) {
    const { shapeId: id, hand } = combo
    return {
      name: scaleDisplayName(scaleOf(combo)),
      tags: [
        ...(id === 'up-1' ? [] : [{ id, label: getScaleShape(id).name }]),
        ...(hand === null ? [] : [handTag(hand)]),
      ],
    }
  }
  const chord: Chord = { root: combo.root, type: getChordType(combo.typeId) }
  const name = chordDisplayName(chord, rootSpelling ?? spellRoot(combo.root))
  const { voicingId: id, hand } = combo
  return {
    name,
    tags: [
      ...(id === 'any' ? [] : [{ id, label: voicings.get(id)?.name ?? id }]),
      ...(hand === undefined ? [] : [handTag(hand)]),
    ],
  }
}
