// Smooth changes (PIANO.md §6.10): from the shape just played to the nearest
// inversion of the next chord. Which chords can be dealt, what a smooth prompt
// adds to a chord prompt, what answers it, and how the chain stays under the
// hand. Pure TS; what "nearest" means is theory/nearest.ts.

import {
  chordPitchClasses,
  getChordType,
  heldShape,
  matches,
  MIDDLE_C,
  nearestShapes,
  type Chord,
} from '../theory'
import { isScaleCombo, type ChordCombo, type Combo } from './combos'
import {
  computeHint,
  REVEAL_AFTER_MISSES,
  wrongHeldKeys,
  type Hint,
} from './hints'
import { poolChordKey } from './progress'
import type { ChordPrompt, Prompt } from './prompts'
import type { PracticeSettings } from './settings'

// Fewer than this and the chain only goes back and forth.
export const SMOOTH_MIN_CHORDS = 3
// More notes than this don't make an inversion one hand holds in an octave.
const MAX_CHORD_NOTES = 4
// How far the middle of the hand may wander from where the chain began, in
// semitones: the next chords are picked to keep it there.
export const SMOOTH_WANDER = 7

// ---- which chords ---------------------------------------------------------

export interface SmoothOffer {
  // What Smooth deals, one per chord whatever voicings the preset lists.
  // Empty when it can't run.
  combos: readonly ChordCombo[]
  // Why there is nothing to deal: the preset never has enough chords for one
  // hand, or too few of them are passed yet.
  blocked: 'too-few' | 'not-passed' | null
}

const chordOf = ({ root, typeId }: ChordCombo): Chord => ({
  root,
  type: getChordType(typeId),
})

// The notes a combo sounds, order aside: C6 and Am7 are one shape.
function sound(combo: Combo): string {
  return isScaleCombo(combo)
    ? ''
    : chordPitchClasses(chordOf(combo))
        .sort((a, b) => a - b)
        .join(' ')
}

// What Smooth can deal from a preset's combos, given its passed chords
// (poolChordKeys, set-aside ones left out).
export function smoothOffer(
  combos: readonly Combo[],
  passed: ReadonlySet<string>,
): SmoothOffer {
  const chords = new Map<string, ChordCombo>()
  for (const combo of combos) {
    if (isScaleCombo(combo)) continue
    if (getChordType(combo.typeId).intervals.length > MAX_CHORD_NOTES) continue
    const { root, typeId } = combo
    chords.set(poolChordKey(combo), {
      root,
      typeId,
      voicingId: 'any',
      smooth: true,
    })
  }
  const enough = (list: readonly ChordCombo[]) =>
    new Set(list.map(sound)).size >= SMOOTH_MIN_CHORDS
  const dealt = [...chords].flatMap(([key, combo]) =>
    passed.has(key) ? [combo] : [],
  )
  if (enough(dealt)) return { combos: dealt, blocked: null }
  return {
    combos: [],
    blocked: enough([...chords.values()]) ? 'not-passed' : 'too-few',
  }
}

// ---- the chain ------------------------------------------------------------

// Where the hand is: the shape just played, and the middle of the one the
// chain began on.
export interface SmoothChain {
  // The chord it was: its record, and its name as it was asked.
  key: string
  name: string
  notes: readonly number[]
  home: number
}

const middle = (notes: readonly number[]) =>
  notes.reduce((sum, note) => sum + note, 0) / notes.length

// A shape taken in another octave (smoothMatches) moves the whole chain there;
// no change to a nearest one goes half as far.
export function smoothChain(
  before: SmoothChain | null,
  key: string,
  name: string,
  notes: readonly number[],
): SmoothChain {
  if (before === null) return { key, name, notes, home: middle(notes) }
  const octaves = Math.round((middle(notes) - middle(before.notes)) / 12)
  return { key, name, notes, home: before.home + 12 * octaves }
}

// Everywhere the hand can be after this chord: where two shapes are as near,
// the player takes either.
function nextShapes(
  hands: readonly (readonly number[])[],
  combo: Combo,
): (readonly number[])[] {
  if (isScaleCombo(combo)) return [...hands]
  const shapes = hands.flatMap((hand) => nearestShapes(hand, chordOf(combo)))
  return [...new Map(shapes.map(({ notes }) => [notes[0], notes])).values()]
}

// The combos that may follow the ones ahead of them, for the dealer: never
// the notes already under the hand, and none that can carry it farther off than
// it may wander, or where all of them can, those that carry it least far.
export function smoothFollowers(
  pool: readonly Combo[],
  ahead: readonly Combo[],
  chain: SmoothChain | null,
): readonly Combo[] {
  const last = ahead.at(-1)
  if (last === undefined) return pool
  // Before the first chord is played, the hand is taken to be at middle C.
  const { notes, home } = chain ?? { notes: [MIDDLE_C], home: MIDDLE_C }
  const here = ahead.reduce(nextShapes, [notes])
  const moving = pool.filter((combo) => sound(combo) !== sound(last))
  if (moving.length === 0) return pool
  const off = moving.map((combo) =>
    Math.max(...nextShapes(here, combo).map((s) => Math.abs(middle(s) - home))),
  )
  const reach = Math.max(SMOOTH_WANDER, Math.min(...off))
  return moving.filter((_, i) => (off[i] ?? 0) <= reach)
}

// ---- the prompt -----------------------------------------------------------

export interface SmoothPart {
  // The shape to move from, or null for the chord that starts the chain: that
  // one may be any close shape, and isn't a change, so nothing is recorded.
  from: SmoothChain | null
  // The shapes that are right, the very nearest first; none for the first.
  shapes: readonly (readonly number[])[]
}

export type SmoothPrompt = ChordPrompt & { smooth: SmoothPart }

export function isSmoothPrompt(prompt: Prompt): prompt is SmoothPrompt {
  return prompt.kind === 'chord' && prompt.smooth !== undefined
}

// The same chord asked from the shape just played.
export function smoothly(
  prompt: ChordPrompt,
  from: SmoothChain | null,
): SmoothPrompt {
  const shapes =
    from === null
      ? []
      : nearestShapes(from.notes, prompt.chord).map(({ notes }) => notes)
  const example = [...(shapes[0] ?? prompt.example)]
  return { ...prompt, example, smooth: { from, shapes } }
}

// "C maj → A min".
export function changeLabel(prompt: SmoothPrompt): string {
  return `${prompt.smooth.from?.name ?? ''} → ${prompt.displayName}`
}

// ---- the answer -----------------------------------------------------------

// How far one shape lies above another of the same inversion, or null.
const apart = (a: readonly number[], b: readonly number[]): number | null => {
  const by = (a[0] ?? 0) - (b[0] ?? 0)
  return a.every((note, i) => note - by === b[i]) ? by : null
}

// Right is the chord in one of its nearest shapes; the global doubling and
// strict-extra-notes settings say what may be held besides (§6.3). Once the
// shape has been shown, any octave of it is: a short keyboard may end before
// the one asked for.
export function smoothMatches(
  held: ReadonlySet<number>,
  prompt: SmoothPrompt,
  settings: PracticeSettings,
  missCount = 0,
): boolean {
  if (!matches(held, prompt.chord, prompt.voicing, settings)) return false
  const shape = heldShape(held, prompt.chord)
  const { from, shapes } = prompt.smooth
  if (shape === null) return false
  if (from === null) return true
  const shown = missCount >= REVEAL_AFTER_MISSES
  return shapes.some((near) => {
    const by = apart(shape, near)
    return by === 0 || (shown && by !== null && by % 12 === 0)
  })
}

// May these keys stay down from the last chord, or the last try, into this one?
// Holding on to the notes the two share is how a smooth change is played.
export function mayStayDown(
  held: ReadonlySet<number>,
  prompt: SmoothPrompt,
): boolean {
  return wrongHeldKeys(held, prompt.chord).length === 0
}

// A wrong chord gets the ordinary marks. The right one, held where it doesn't
// answer, is told so in words of its own.
export function smoothHint(
  missCount: number,
  held: ReadonlySet<number>,
  prompt: SmoothPrompt,
  settings: PracticeSettings,
): Hint {
  if (!matches(held, prompt.chord, prompt.voicing, settings)) {
    return computeHint(missCount, held, prompt, settings)
  }
  if (missCount >= REVEAL_AFTER_MISSES) {
    return { kind: 'reveal', notes: [...prompt.example], farther: true }
  }
  return {
    kind: 'farther',
    text:
      heldShape(held, prompt.chord) === null
        ? 'Right chord, but keep its notes within an octave'
        : 'Right chord, but a nearer shape is there',
  }
}
