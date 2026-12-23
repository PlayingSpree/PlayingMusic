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
  rankShapes,
  type Chord,
} from '../theory'
import { comboKey, isScaleCombo, type ChordCombo, type Combo } from './combos'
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
// semitones. The next chords are picked to keep it there, and one that would
// lead farther starts the chain again.
export const SMOOTH_WANDER = 7
// How many times round the chords one of them may be left out, before it is next
// whether or not the chain has to start again for it.
export const SMOOTH_WAIT_ROUNDS = 2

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

// How many octaves one shape lies above another, or null where it is another
// inversion.
function octavesApart(
  a: readonly number[],
  b: readonly number[],
): number | null {
  const by = (a[0] ?? 0) - (b[0] ?? 0)
  return by % 12 === 0 && a.every((note, i) => note - by === b[i])
    ? by / 12
    : null
}

// `asked` are the shapes that were right. One of them taken in another octave
// (smoothMatches) moves the whole chain there.
export function smoothChain(
  before: SmoothChain | null,
  key: string,
  name: string,
  notes: readonly number[],
  asked: readonly (readonly number[])[] = [],
): SmoothChain {
  if (before === null) return { key, name, notes, home: middle(notes) }
  const octaves = asked.flatMap((shape) => octavesApart(notes, shape) ?? [])
  return { key, name, notes, home: before.home + 12 * (octaves[0] ?? 0) }
}

// The shapes that answer a chord: the nearest to the hand, the very nearest
// first. Where one of them would lead too far off, the chain starts again
// (`back`), on the shape nearest to where it began.
function moveTo(
  hand: readonly number[],
  chord: Chord,
  home: number,
): { back: boolean; shapes: (readonly number[])[] } {
  const inReach = (notes: readonly number[]) =>
    Math.abs(middle(notes) - home) <= SMOOTH_WANDER
  const near = nearestShapes(hand, chord).map(({ notes }) => notes)
  if (near.every(inReach)) return { back: false, shapes: near }
  const [start] = rankShapes([Math.round(home)], chord)
  return { back: true, shapes: start === undefined ? [] : [start.notes] }
}

// The combos that may follow the ones ahead of them, for the dealer: never
// the notes already under the hand, and where there is a choice only those the
// chain can go on to, whichever of two near shapes the player takes. `reached`
// are the chords changed to so far, the last one last: one left out too long is
// next. One that only started the chain again still waits for a change to it.
export function smoothFollowers(
  pool: readonly Combo[],
  ahead: readonly Combo[],
  chain: SmoothChain | null,
  reached: readonly string[] = [],
): readonly Combo[] {
  const last = ahead.at(-1)
  if (last === undefined) return pool
  // Before the first chord is played, the hand is taken to be at middle C.
  const { notes, home } = chain ?? { notes: [MIDDLE_C], home: MIDDLE_C }
  const moving = pool.filter((combo) => sound(combo) !== sound(last))
  if (moving.length === 0) return pool

  const order = [...reached, ...ahead.map(comboKey)]
  const waited = (combo: Combo) =>
    order.length - 1 - order.lastIndexOf(comboKey(combo))
  const longest = Math.max(...moving.map(waited))
  if (longest >= SMOOTH_WAIT_ROUNDS * pool.length) {
    return moving.filter((combo) => waited(combo) === longest)
  }

  // Everywhere the hand can be by then.
  let hands: (readonly number[])[] = [notes]
  const moves = (combo: Combo) =>
    isScaleCombo(combo)
      ? []
      : hands.map((hand) => moveTo(hand, chordOf(combo), home))
  for (const combo of ahead) {
    const shapes = moves(combo).flatMap((move) => move.shapes)
    hands = [...new Map(shapes.map((shape) => [shape[0], shape])).values()]
  }
  const staying = moving.filter((combo) => moves(combo).every((m) => !m.back))
  return staying.length > 0 ? staying : moving
}

// ---- the prompt -----------------------------------------------------------

export interface SmoothPart {
  // The shape to move from, or null for a chord that starts the chain: that
  // isn't a change, so nothing is recorded.
  from: SmoothChain | null
  // The shapes that are right, the very nearest first. None for the first chord,
  // which may be any close shape.
  shapes: readonly (readonly number[])[]
  // The middle of the hand where the chain began; null for the first chord. With
  // no `from`, the chain starts again there, and the shape is shown.
  home: number | null
}

export type SmoothPrompt = ChordPrompt & { smooth: SmoothPart }

export function isSmoothPrompt(prompt: Prompt): prompt is SmoothPrompt {
  return prompt.kind === 'chord' && prompt.smooth !== undefined
}

// The same chord asked from the shape just played, or, where that would lead
// too far off, back where the chain began.
export function smoothly(
  prompt: ChordPrompt,
  chain: SmoothChain | null,
): SmoothPrompt {
  if (chain === null) {
    return { ...prompt, smooth: { from: null, shapes: [], home: null } }
  }
  const { home } = chain
  const { back, shapes } = moveTo(chain.notes, prompt.chord, home)
  const example = [...(shapes[0] ?? prompt.example)]
  const from = back ? null : chain
  return { ...prompt, example, smooth: { from, shapes, home } }
}

// Does the chain start again with this chord, back where it began?
export function startsAgain({ from, home }: SmoothPart): boolean {
  return from === null && home !== null
}

// "C maj → A min".
export function changeLabel(prompt: SmoothPrompt): string {
  return `${prompt.smooth.from?.name ?? ''} → ${prompt.displayName}`
}

// ---- the answer -----------------------------------------------------------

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
  const { shapes, home } = prompt.smooth
  if (shape === null) return false
  if (home === null) return true
  const shown = missCount >= REVEAL_AFTER_MISSES
  return shapes.some((asked) => {
    const octaves = octavesApart(shape, asked)
    return octaves === 0 || (shown && octaves !== null)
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
  // Its shape is on the keyboard from the start.
  if (startsAgain(prompt.smooth)) {
    return {
      kind: 'farther',
      text: 'Right chord, but play it where it is shown',
    }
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
