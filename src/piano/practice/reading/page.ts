// The page generator (PIANO.md §6.8): a short piece nobody has seen, from a
// level and a seed. The same two always give the same page.
//
// It is built the way a simple tune is: two phrases over a plain chord
// progression, the first ending open on V and the second closed on the tonic,
// with the second phrase echoing the first one's rhythm. The melody is a random
// walk drawn so that it is certain to land on that last tonic: how likely each
// note is already counts what can still follow it, so nothing is ever thrown
// away and retried for getting stuck.

import {
  barTicks,
  getScaleType,
  HANDS,
  pitchClass,
  scaleKeySignatureTonic,
  spellMidiNote,
  spellScale,
  staffStep,
  type Hand,
  type NoteSpelling,
  type Score,
  type ScoreBar,
  type ScoreEvent,
  type SpelledNote,
  type TimeSignature,
} from '../../theory'
import type { Rng } from '../generator'
import {
  MAX_HAND_SPAN,
  readingLevel,
  type ReadingKey,
  type ReadingLevel,
  type RhythmCell,
  type RhythmCells,
} from './levels'
import { lineStep, onLedgerLine, skillShare, type SkillId } from './skills'

const MIDDLE_C_LINE = 28 // as a staff step, sharp or not

export interface ReadingPage {
  level: number
  seed: number
  score: Score
}

// mulberry32: small, fast, and the same everywhere.
export function seededRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function newSeed(rng: Rng = Math.random): number {
  return Math.floor(rng() * 4294967296)
}

// How many tries a page gets at showing what its level adds. The rarest thing is
// on two drafts in five, so this many never run out; the last one would stand
// whatever it held, so that a page always comes.
const TRIES = 100

// How many pages a leaning one is the best of. Choosing among whole pages keeps
// everything a page promises, and a handful still leaves them unalike.
const LEAN_CHOICES = 6

export interface PageOptions {
  bars?: 4 | 8 // the level's own when left out
  lean?: SkillId | null // what the page should have more of
}

export function generatePage(
  level: number,
  seed: number,
  { bars, lean = null }: PageOptions = {},
): ReadingPage {
  const own = readingLevel(level)
  const spec = bars === undefined ? own : { ...own, bars }
  const rng = seededRng(seed)
  if (lean === null) return { level, seed, score: finishedPage(spec, rng) }
  const pages = Array.from({ length: LEAN_CHOICES }, () => {
    const score = finishedPage(spec, rng)
    return { score, share: skillShare(score, lean) }
  })
  const best = pages.reduce((a, b) => (b.share > a.share ? b : a))
  return { level, seed, score: best.score }
}

function finishedPage(spec: ReadingLevel, rng: Rng): Score {
  let score = draftPage(spec, rng)
  for (let i = 1; i < TRIES && !showsLevel(score, spec); i++) {
    score = draftPage(spec, rng)
  }
  return score
}

function showsLevel(score: Score, { shows }: ReadingLevel): boolean {
  const { skills, span = 0, outside = false } = shows
  return (
    handSpan(score) >= span &&
    (!outside || hasOutside(score)) &&
    skills.every((id) => skillShare(score, id) > 0)
  )
}

// The most steps either hand's line covers, by the notes the eye follows.
function handSpan(score: Score): number {
  const spans = HANDS.map((hand) => {
    const steps = score.bars.flatMap((bar) =>
      bar[hand].flatMap((event) => lineStep(event, hand) ?? []),
    )
    return steps.length === 0 ? 0 : Math.max(...steps) - Math.min(...steps)
  })
  return Math.max(...spans)
}

function hasOutside(score: Score): boolean {
  return score.bars.some((bar) =>
    HANDS.some((hand) =>
      bar[hand].some(({ notes }) =>
        notes.some(
          (note) =>
            staffStep(note) !== MIDDLE_C_LINE && onLedgerLine(note, hand),
        ),
      ),
    ),
  )
}

function pick<T>(items: readonly T[], rng: Rng): T {
  const item =
    items[Math.min(items.length - 1, Math.floor(rng() * items.length))]
  if (item === undefined) throw new Error('Nothing to pick from')
  return item
}

function pickWeighted(weights: readonly number[], rng: Rng): number {
  const total = weights.reduce((sum, w) => sum + w, 0)
  let left = rng() * total
  let last = 0
  for (let i = 0; i < weights.length; i++) {
    const weight = weights[i] ?? 0
    if (weight <= 0) continue
    last = i
    left -= weight
    if (left < 0) return i
  }
  return last // rounding can walk past the end
}

const mod7 = (n: number) => ((n % 7) + 7) % 7

// ——— The key ———

// The key's notes as steps: 0 is a tonic, 7 the one above it.
class KeyNotes {
  readonly minor: boolean
  // Minor raises its seventh over V, once the level has accidentals.
  readonly raises: boolean
  readonly signature: NoteSpelling
  private readonly tonic: number
  private readonly degrees: { semitones: number; spelling: NoteSpelling }[]

  constructor(key: ReadingKey, raises: boolean) {
    this.minor = key.minor === true
    this.raises = this.minor && raises
    this.tonic = key.tonic
    const type = getScaleType(this.minor ? 'natural-minor' : 'major')
    const scale = { root: key.tonic, type }
    this.signature = scaleKeySignatureTonic(scale)
    const spellings = spellScale(scale)
    this.degrees = type.intervals.map((interval, i) => {
      const spelling = spellings[i]
      if (spelling === undefined) throw new Error(`No spelling for ${i}`)
      return { semitones: interval.semitones, spelling }
    })
  }

  note(step: number, chord: number): SpelledNote {
    const degree = this.degrees[mod7(step)]
    if (degree === undefined) throw new Error(`No degree for ${step}`)
    const midi = this.tonic + 12 * Math.floor(step / 7) + degree.semitones
    const plain = spellMidiNote(midi, degree.spelling)
    return this.raises && chord === V && mod7(step) === 6
      ? raised(plain)
      : plain
  }

  midi(step: number): number {
    return this.note(step, I).midi
  }

  // The steps whose notes lie within a range, raised or not.
  within(low: number, high: number): number[] {
    const steps: number[] = []
    for (let step = 0; this.midi(step) <= high; step++) {
      const inside = this.note(step, V).midi <= high
      if (this.midi(step) >= low && inside) steps.push(step)
    }
    return steps
  }

  // Natural minor's V has a flat third, which is no V at all: levels without
  // accidentals leave it out.
  inChord(step: number, chord: number): boolean {
    const third = mod7(step - chord) === 2
    if (third && chord === V && this.minor && !this.raises) return false
    return third || mod7(step - chord) === 0 || mod7(step - chord) === 4
  }
}

function raised(note: SpelledNote): SpelledNote {
  const spelling: NoteSpelling = {
    letter: note.letter,
    accidental: note.accidental + 1,
    pc: pitchClass(note.midi + 1),
  }
  return spellMidiNote(note.midi + 1, spelling)
}

// ——— Harmony: one chord a bar, as scale steps ———

const I = 0
const IV = 3
const V = 4
const VI = 5
const II = 1

const OPEN_PHRASES = [
  [I, IV, I, V],
  [I, VI, IV, V],
  [I, IV, II, V],
  [I, I, IV, V],
]
const CLOSED_PHRASES = [
  [I, IV, V, I],
  [I, VI, V, I],
  [IV, I, V, I],
  [I, II, V, I],
]

function progression(bars: number, minor: boolean, rng: Rng): number[] {
  const open = bars > 4 ? pick(OPEN_PHRASES, rng) : []
  const chords = [...open, ...pick(CLOSED_PHRASES, rng)]
  // Minor's II is a diminished chord; IV does its work.
  return minor ? chords.map((chord) => (chord === II ? IV : chord)) : chords
}

// ——— Rhythm ———

type BeatGroup = keyof RhythmCells

function beatGroup(time: TimeSignature): BeatGroup {
  if (time.beatValue === 8) return 'six'
  return time.beats === 3 ? 'three' : 'half'
}

function barRhythm(
  cells: readonly RhythmCell[],
  fresh: readonly RhythmCell[],
  length: number,
  rng: Rng,
): number[] {
  const out: number[] = []
  let filled = 0
  let first = fresh.length > 0
  while (filled < length) {
    const from = first ? fresh : cells
    const cell =
      from[
        pickWeighted(
          from.map((c) => c.weight),
          rng,
        )
      ]
    if (cell === undefined) throw new Error('No rhythm to fill a bar with')
    out.push(...cell.ticks)
    filled += cell.ticks.reduce((sum, ticks) => sum + ticks, 0)
    first = false
  }
  return out
}

const PHRASE_ENDS: Record<BeatGroup, readonly number[][]> = {
  half: [[48], [24, 24], [12, 12, 24]],
  three: [[36], [12, 24]],
  six: [[36], [18, 18]],
}

function melodyRhythm(
  spec: ReadingLevel,
  time: TimeSignature,
  rng: Rng,
): number[][] {
  const group = beatGroup(time)
  const length = barTicks(time)
  const plain = () => barRhythm(spec.cells[group], [], length, rng)
  const fresh = barRhythm(spec.cells[group], spec.fresh[group], length, rng)
  const phrase = (a: number[], b: number[], end: number[]) => [
    a,
    b,
    rng() < 0.5 ? a : plain(),
    end,
  ]
  const a = rng() < 0.5 ? fresh : plain()
  const b = a === fresh ? plain() : fresh
  const last = PHRASE_ENDS[group][0] ?? [length]
  const closing = phrase(a, b, last)
  return spec.bars > 4
    ? [...phrase(a, b, pick(PHRASE_ENDS[group], rng)), ...closing]
    : closing
}

// ——— Lines: a walk over the key's steps ———

interface LineNote {
  ticks: number
  bar: number
  chord: number
  downbeat: boolean // the first note of its bar
}

interface LineRules {
  steps: readonly number[] // where the line may go, low to high
  moves: readonly number[]
  bass: boolean // bars start on their chord's root
  ends: 'tonic' | 'open' // how the last note sits
}

// Whether the line just leapt, or has just repeated a note, shapes what comes
// next: a leap is answered by a step back, and no note is played three times.
type Went = 'step' | 'leapUp' | 'leapDown' | 'repeat'
const LEAP = 3

function wentBy(move: number): Went {
  if (move === 0) return 'repeat'
  if (move >= LEAP) return 'leapUp'
  return move <= -LEAP ? 'leapDown' : 'step'
}

function moveWeight(
  went: Went,
  move: number,
  moves: readonly number[],
): number {
  const size = Math.abs(move)
  const weight = moves[size] ?? 0
  if (went === 'repeat') return move === 0 ? 0 : weight
  if (went === 'step') return weight
  const back = went === 'leapUp' ? move < 0 : move > 0
  if (back) return size < LEAP ? weight * 2.5 : weight
  return size >= LEAP ? weight * 0.05 : weight * 0.3
}

function noteWeight(
  step: number,
  note: LineNote,
  last: boolean,
  key: KeyNotes,
  rules: LineRules,
): number {
  const root = mod7(step - note.chord) === 0
  if (last && rules.ends === 'tonic') return mod7(step) === 0 ? 1 : 0
  const inChord = key.inChord(step, note.chord)
  const low = rules.steps[0] ?? 0
  const span = Math.max(1, rules.steps.length - 1)
  const fromMiddle = (2 * (step - low)) / span - 1
  let weight = Math.exp(-0.35 * fromMiddle * fromMiddle)
  if (rules.bass && note.downbeat) weight *= root ? 6 : 0.5
  if (note.downbeat || last) weight *= inChord ? 4 : 0.5
  else if (note.ticks >= 24) weight *= inChord ? 1.5 : 0.4
  // A bare flat seventh sounds like a slip where V wants its leading note.
  if (key.minor && !key.raises && mod7(step) === 6) weight *= 0.15
  return weight
}

function walk(
  notes: readonly LineNote[],
  key: KeyNotes,
  rules: LineRules,
  rng: Rng,
): number[] {
  const { steps, moves } = rules
  // weights[i][s]: how well steps[s] suits note i by itself.
  const weights = notes.map((note, i) =>
    steps.map((step) =>
      noteWeight(step, note, i === notes.length - 1, key, rules),
    ),
  )
  // How much weight can still follow note i standing at steps[s]. Zero means
  // the line could no longer end where it must.
  type Ahead = Record<Went, number[]>
  const table = (row: (went: Went) => number[]): Ahead => ({
    step: row('step'),
    leapUp: row('leapUp'),
    leapDown: row('leapDown'),
    repeat: row('repeat'),
  })
  const ahead: Ahead[] = []
  ahead[notes.length - 1] = table(() => steps.map(() => 1))
  for (let i = notes.length - 2; i >= 0; i--) {
    const next = ahead[i + 1]
    const suits = weights[i + 1] ?? []
    let top = 0
    const now = table((went) =>
      steps.map((from) => {
        let sum = 0
        steps.forEach((to, t) => {
          const move = to - from
          const weight = moveWeight(went, move, moves)
          if (weight === 0) return
          sum += weight * (suits[t] ?? 0) * (next?.[wentBy(move)][t] ?? 0)
        })
        top = Math.max(top, sum)
        return sum
      }),
    )
    ahead[i] = table((went) => now[went].map((value) => value / (top || 1)))
  }

  const line: number[] = []
  let went: Went = 'step'
  for (let i = 0; i < notes.length; i++) {
    const from = line[i - 1]
    const options = steps.map((to, t) => {
      const move = from === undefined ? 0 : to - from
      const reach = from === undefined ? 1 : moveWeight(went, move, moves)
      const now = from === undefined ? 'step' : wentBy(move)
      return reach * (weights[i]?.[t] ?? 0) * (ahead[i]?.[now][t] ?? 0)
    })
    const to = steps[pickWeighted(options, rng)]
    if (to === undefined) throw new Error('A line with nowhere to go')
    went = from === undefined ? 'step' : wentBy(to - from)
    line.push(to)
  }
  return line
}

function lineNotes(
  rhythm: readonly (readonly number[])[],
  chords: readonly number[],
  firstBar: number,
): LineNote[] {
  return rhythm.flatMap((bar, i) =>
    bar.map((ticks, n) => ({
      ticks,
      bar: firstBar + i,
      chord: chords[firstBar + i] ?? I,
      downbeat: n === 0,
    })),
  )
}

// The stretch of keys a hand's line stays in. A five-finger one sits on C, F or
// G; a wider one goes anywhere, with a pull to the ends where the ledger lines
// are.
function window(
  key: KeyNotes,
  range: { low: number; high: number },
  size: number,
  rng: Rng,
): number[] {
  const steps = key.within(range.low, range.high)
  const starts = steps
    .slice(0, Math.max(1, steps.length - size + 1))
    .filter((step) => size > 5 || [I, IV, V].includes(mod7(step)))
  const end = rng()
  const start =
    size > 5 && end < 0.2
      ? starts[0]
      : size > 5 && end > 0.8
        ? starts[starts.length - 1]
        : pick(starts, rng)
  return steps.filter(
    (step) => start !== undefined && step >= start && step < start + size,
  )
}

// ——— The left hand under a melody ———

type Bars = ScoreEvent[][]

function leftHand(
  spec: ReadingLevel,
  key: KeyNotes,
  chords: readonly number[],
  time: TimeSignature,
  steps: readonly number[],
  rng: Rng,
): Bars {
  const length = barTicks(time)
  const style = pick(spec.leftHand, rng)
  const lastBar = chords.length - 1
  if (style === 'walking') {
    const group = beatGroup(time)
    const cells: Record<BeatGroup, RhythmCell[]> = {
      half: [
        { weight: 2, ticks: [12, 12] },
        { weight: 1, ticks: [24] },
      ],
      three: [
        { weight: 2, ticks: [12, 12, 12] },
        { weight: 1, ticks: [24, 12] },
      ],
      six: [{ weight: 1, ticks: [12, 6] }],
    }
    const rhythm = chords.map((_, bar) =>
      bar === lastBar ? [length] : barRhythm(cells[group], [], length, rng),
    )
    const notes = lineNotes(rhythm, chords, 0)
    const rules: LineRules = {
      steps,
      moves: [0, 1, 0.5, 0.4, 0.4, 0.15, 0, 0.15],
      bass: true,
      ends: 'tonic',
    }
    return toBars(notes, walk(notes, key, rules, rng), key, chords.length)
  }

  const halves = time.beats === 3 ? [24, 12] : [length / 2, length / 2]
  let near = steps[Math.floor(steps.length / 2)] ?? 0
  // The chord's notes stacked from the one nearest to where the hand is, with
  // its root preferred at the bottom.
  const stack = (chord: number, size: number, rootOnly: boolean): number[] => {
    const tones = steps.filter((step) => key.inChord(step, chord))
    const options = tones
      .map((_, i) => tones.slice(i, i + size))
      .filter((notes) => notes.length === size)
      .filter((notes) => {
        const top = notes[notes.length - 1] ?? 0
        const low = notes[0] ?? 0
        return key.midi(top) - key.midi(low) < MAX_HAND_SPAN
      })
    const weights = options.map((notes) => {
      const low = notes[0] ?? 0
      const root = mod7(low - chord) === 0
      if (rootOnly && !root) return 0
      return (root ? 3 : 1) / (1 + (low - near) ** 2 / 6)
    })
    const chosen = options[pickWeighted(weights, rng)]
    if (chosen === undefined) throw new Error('No chord in reach')
    near = chosen[0] ?? near
    return chosen
  }

  return chords.map((chord, bar) => {
    const outer = bar === 0 || bar === lastBar
    const event = (ticks: number, notes: readonly number[]): ScoreEvent => ({
      ticks,
      notes: notes.map((step) => key.note(step, chord)),
    })
    switch (style) {
      case 'held':
        return [event(length, stack(chord, 1, outer))]
      case 'halves': {
        if (bar === lastBar) return [event(length, stack(chord, 1, true))]
        const first = stack(chord, 1, true)
        const others = steps.filter(
          (step) =>
            key.inChord(step, chord) &&
            step !== first[0] &&
            Math.abs(step - (first[0] ?? 0)) <= 4,
        )
        const second = others.length > 0 ? [pick(others, rng)] : first
        return [event(halves[0] ?? 0, first), event(halves[1] ?? 0, second)]
      }
      case 'pairs': {
        const split = !outer && rng() < 0.35
        return split
          ? halves.map((ticks) => event(ticks, stack(chord, 2, false)))
          : [event(length, stack(chord, 2, outer))]
      }
      case 'blocks': {
        const split = bar !== lastBar && rng() < 0.6
        const notes = stack(chord, 3, bar === lastBar)
        return split
          ? halves.map((ticks) => event(ticks, notes))
          : [event(length, notes)]
      }
      case 'broken': {
        const notes = stack(chord, 3, outer)
        if (bar === lastBar) return [event(length, notes)]
        const order =
          time.beatValue === 8
            ? [0, 1, 2, 0, 1, 2]
            : time.beats === 3
              ? [0, 1, 2, 1, 2, 1]
              : [0, 2, 1, 2, 0, 2, 1, 2]
        return order.map((i) => event(6, [notes[i] ?? near]))
      }
    }
  })
}

function toBars(
  notes: readonly LineNote[],
  line: readonly number[],
  key: KeyNotes,
  bars: number,
): Bars {
  const out: Bars = Array.from({ length: bars }, () => [])
  notes.forEach((note, i) => {
    out[note.bar]?.push({
      ticks: note.ticks,
      notes: [key.note(line[i] ?? 0, note.chord)],
    })
  })
  return out
}

// ——— The page ———

function draftPage(spec: ReadingLevel, rng: Rng): Score {
  const time = pick(spec.times, rng)
  const choice = pick(spec.keys, rng)
  const key = new KeyNotes(choice, spec.accidentals > 0)
  const chords = progression(spec.bars, key.minor, rng)
  const rhythm = melodyRhythm(spec, time, rng)
  const rest = (): ScoreEvent[] => [{ ticks: barTicks(time), notes: [] }]
  const hands: Record<Hand, Bars> = {
    rh: chords.map(rest),
    lh: chords.map(rest),
  }

  // Which hand has the melody, by stretches of bars.
  const firstHand: Hand = spec.hands === 'together' || rng() < 0.5 ? 'rh' : 'lh'
  const other: Hand = firstHand === 'rh' ? 'lh' : 'rh'
  const stretch =
    spec.hands === 'turns'
      ? rng() < 0.6 || spec.bars <= 4
        ? 2
        : 4
      : chords.length
  const windows: Record<Hand, number[]> = {
    rh: window(key, spec.right, spec.window, rng),
    lh: window(key, spec.left, spec.window, rng),
  }
  for (let bar = 0; bar < chords.length; bar += stretch) {
    const hand = (bar / stretch) % 2 === 0 ? firstHand : other
    const notes = lineNotes(rhythm.slice(bar, bar + stretch), chords, bar)
    const rules: LineRules = {
      steps: windows[hand],
      moves: spec.moves,
      bass: false,
      ends: bar + stretch >= chords.length ? 'tonic' : 'open',
    }
    const line = walk(notes, key, rules, rng)
    const bars = toBars(notes, line, key, chords.length)
    for (let i = bar; i < bar + stretch; i++) {
      hands[hand][i] = bars[i] ?? rest()
    }
  }

  if (spec.hands === 'together') {
    // The hands never share or cross keys: the left stays below the melody's
    // stretch, with a key to spare for a raised note.
    const floor = Math.min(...windows.rh.map((step) => key.midi(step)))
    const high = Math.min(spec.left.high, floor - 2)
    const steps = window(key, { low: spec.left.low, high }, 10, rng)
    hands.lh = leftHand(spec, key, chords, time, steps, rng)
  }

  if (spec.accidentals > 0) raisePassingNotes(hands.rh, spec, rng)
  if (spec.doubles > 0) {
    thicken(hands.rh, spec, key, chords, windows.rh, rng)
  }

  const bars: ScoreBar[] = chords.map((_, i) => ({
    rh: hands.rh[i] ?? rest(),
    lh: hands.lh[i] ?? rest(),
  }))
  return { signature: key.signature, time, bars }
}

// A passing note a whole step under the next is raised into it: F to G becomes
// F♯ to G. Always at least one, where the melody has a place for it.
function raisePassingNotes(bars: Bars, spec: ReadingLevel, rng: Rng): void {
  const places: { bar: ScoreEvent[]; at: number; note: SpelledNote }[] = []
  bars.forEach((bar) => {
    for (let at = 1; at < bar.length - 1; at++) {
      const event = bar[at]
      const note = event?.notes[0]
      const next = bar[at + 1]?.notes[0]
      if (event === undefined || note === undefined || next === undefined) {
        continue
      }
      if (
        event.ticks <= 12 &&
        next.midi - note.midi === 2 &&
        next.letter !== note.letter &&
        note.accidental < 1
      ) {
        places.push({ bar, at, note })
      }
    }
  })
  if (places.length === 0) return
  const sure = Math.floor(rng() * places.length)
  places.forEach(({ bar, at, note }, i) => {
    if (i !== sure && rng() >= spec.accidentals) return
    const event = bar[at]
    if (event !== undefined) bar[at] = { ...event, notes: [raised(note)] }
  })
}

// Some longer melody notes get a third or a sixth under them.
function thicken(
  bars: Bars,
  spec: ReadingLevel,
  key: KeyNotes,
  chords: readonly number[],
  steps: readonly number[],
  rng: Rng,
): void {
  bars.forEach((bar, i) => {
    const chord = chords[i] ?? I
    bar.forEach((event, at) => {
      const top = event.notes[0]
      if (top === undefined || event.ticks < 12 || rng() >= spec.doubles) return
      const own = steps.find((step) => key.note(step, chord).midi === top.midi)
      if (own === undefined) return // a raised note stays alone
      const under = [own - 2, own - 5].filter(
        (step) => steps.includes(step) && key.inChord(step, chord),
      )
      if (under.length === 0) return
      bar[at] = {
        ...event,
        notes: [key.note(pick(under, rng), chord), top],
      }
    })
  })
}
