// What you play instead (PIANO.md §6.4): which wrong note stood in for which
// right one, and which of those keep coming back. Pure TS.

import {
  CHORD_TYPES,
  chordPitchClasses,
  chordRootNames,
  formatSpelling,
  chordDisplayName,
  getChordType,
  getScaleType,
  identifyChord,
  MAJOR_SCALE_SEMITONES,
  pitchClass,
  scaleDisplayName,
  scalePitchClasses,
  spellBeside,
  spellChord,
  spellChordTone,
  spellRoot,
  spellScale,
  type Chord,
  type NoteSpelling,
  type PitchClass,
  type Scale,
} from '../theory'
import { isScaleCombo, parseComboKey, type Side } from './combos'
import { degreeName } from './hints'
import type { Prompt } from './prompts'

// After the first wrong key the rest of the hand is still landing: how long to
// wait for it before reading what was played.
export const HEAR_OUT_MS = 250

// A wrong note is a habit at this many times — on one item, or on this many
// roots of one type.
export const HABIT_TIMES = 3
// This many right answers since the last time, and it is forgotten.
export const RIGHTS_TO_CLEAR = 3
// How many mistakes are kept per item, and how high one is counted.
export const WRONG_NOTES_KEPT = 4
export const MAX_WRONG_TIMES = 99
// How many habits the Ready? panel and the Report name.
export const HABITS_SHOWN = 3

// A wrong key stands in for a right one at most this far away.
const MAX_STEP = 2

// `played` where `right` belongs, both in semitones above the root (0–11).
export interface WrongNote {
  right: number
  played: number
}

export interface WrongCount {
  times: number
  since: number // right answers since the last time
}

// By item (poolChordKey), then by the wrong notes of one rep together
// ('4>3,11>10'). An item with none is absent.
export type WrongNotes = Readonly<
  Record<string, Readonly<Record<string, WrongCount>>>
>

export interface WrongNotesSource {
  all(): WrongNotes
  save(next: WrongNotes): void
}

const keyOf = ({ right, played }: WrongNote) => `${right}>${played}`
const keyOfAll = (wrong: readonly WrongNote[]) => wrong.map(keyOf).join(',')

// Null unless it is as keyOfAll writes it: from the root up, one for each right
// note.
export function parseWrongNotes(key: string): WrongNote[] | null {
  const wrong: WrongNote[] = []
  for (const part of key.split(',')) {
    const [, right, played] = /^(\d{1,2})>(\d{1,2})$/.exec(part) ?? []
    if (right === undefined || played === undefined) return null
    const note = { right: Number(right), played: Number(played) }
    if (note.right > 11 || note.played > 11 || note.right === note.played) {
      return null
    }
    if (note.right <= (wrong.at(-1)?.right ?? -1)) return null
    wrong.push(note)
  }
  return wrong
}

// How far the played note is from the right one, the short way round.
function stepOf({ right, played }: WrongNote): number {
  return ((played - right + 18) % 12) - 6
}

// ---- reading a miss -------------------------------------------------------

// What a held-set miss put in place of what: [] when it says nothing, being a
// brushed key, a hunt, or right notes in the wrong shape.
export function readWrongNotes(
  pressed: Iterable<number>,
  prompt: Prompt,
): WrongNote[] {
  const root = prompt.kind === 'chord' ? prompt.chord.root : prompt.scale.root
  const above = (note: number) => pitchClass(note - root)
  const right = new Set(prompt.example.map(above))
  // A pattern may leave out a chord tone, which is then no wrong note either.
  const own = new Set([
    ...right,
    ...(prompt.kind === 'chord'
      ? chordPitchClasses(prompt.chord).map(above)
      : []),
  ])
  const played = new Set([...pressed].map(above))
  const foreign = [...played].filter((pc) => !own.has(pc))
  // One wrong key and nothing else is a hunt; a whole answer of them isn't.
  if (foreign.length === played.size && played.size < right.size) return []

  const wrong: WrongNote[] = []
  for (const pc of foreign) {
    // The nearest right note, which has to be missing: beside one that is
    // down, the key was only brushed.
    const distance = (tone: number) =>
      Math.abs(stepOf({ right: tone, played: pc }))
    const nearest = Math.min(...[...right].map(distance))
    const missing = [...right].filter(
      (tone) => distance(tone) === nearest && !played.has(tone),
    )
    const [tone] = missing
    if (nearest > MAX_STEP || tone === undefined || missing.length > 1) {
      return []
    }
    wrong.push({ right: tone, played: pc })
  }
  if (new Set(wrong.map((w) => w.right)).size < wrong.length) return []
  // Two wrong notes at once mean something as another chord, or in a scale.
  const together =
    wrong.length < 2 ||
    (prompt.kind === 'chord'
      ? chordPlayed(prompt.chord, wrong) !== null
      : wrong.length === 2)
  return together ? wrong : []
}

// A wrong key in a run, where `expected` was next: one that isn't in the scale.
// A note of it is a step skipped or played twice.
export function readRunNote(
  note: number,
  expected: number,
  scale: Scale,
): WrongNote | null {
  if (Math.abs(note - expected) > MAX_STEP) return null
  if (scalePitchClasses(scale).includes(pitchClass(note))) return null
  return {
    right: pitchClass(expected - scale.root),
    played: pitchClass(note - scale.root),
  }
}

// The chord these wrong notes make of the one asked, if the app knows it.
function chordPlayed(chord: Chord, wrong: readonly WrongNote[]): Chord | null {
  // A pattern's added 2nd is no part of the chord, so nor is what replaced it.
  const own = chord.type.intervals.map(({ semitones }) => pitchClass(semitones))
  if (!wrong.every(({ right }) => own.includes(right))) return null
  const notes = chord.type.intervals.map(({ semitones }) => {
    const tone = pitchClass(semitones)
    const swap = wrong.find(({ right }) => right === tone)
    return swap === undefined ? tone : tone + stepOf(swap)
  })
  const pcs = new Set(notes.map((n) => pitchClass(chord.root + n)))
  // Under the asked root first: C maj6 played for C maj7 is not an A min7.
  const type = CHORD_TYPES.find((type) => {
    const tones = chordPitchClasses({ root: chord.root, type })
    return tones.length === pcs.size && tones.every((pc) => pcs.has(pc))
  })
  if (type !== undefined) return { root: chord.root, type }
  return identifyChord(notes.map((n) => 60 + chord.root + n))
}

// ---- counting -------------------------------------------------------------

// The counts after one completed rep of an item, its wrong notes counted
// together: E and G in one C dim are C maj, in two they are not. A miss of another kind leaves a
// wrong note as it was: only a right answer shows it gone.
export function countRep(
  all: WrongNotes,
  item: string,
  wrong: readonly WrongNote[],
  right: boolean,
): WrongNotes {
  if (wrong.length === 0 && (!right || all[item] === undefined)) return all
  const { [item]: before = {}, ...rest } = all
  const counts = new Map(
    Object.entries(before)
      .map(([key, { times, since }]): [string, WrongCount] => [
        key,
        { times, since: since + (right ? 1 : 0) },
      ])
      .filter(([, { since }]) => since < RIGHTS_TO_CLEAR),
  )
  if (wrong.length > 0) {
    const key = keyOfAll([...wrong].sort((a, b) => a.right - b.right))
    const times = Math.min((counts.get(key)?.times ?? 0) + 1, MAX_WRONG_TIMES)
    counts.delete(key) // the latest goes last
    counts.set(key, { times, since: 0 })
  }
  // The one longest out of play makes room.
  const kept = [...counts].slice(-WRONG_NOTES_KEPT)
  return kept.length === 0
    ? rest
    : { ...rest, [item]: Object.fromEntries(kept) }
}

// ---- habits ---------------------------------------------------------------

// Wrong notes that keep coming back, on one item or on several of one type.
export interface Habit {
  items: readonly string[]
  wrong: readonly WrongNote[]
  times: number
}

const typeOf = (item: string) => item.replace(/\d+:/, '')

export const itemSide = (item: string): Side =>
  item.startsWith('s:') ? 'scales' : 'chords'

const within = (few: readonly WrongNote[], many: readonly WrongNote[]) =>
  few.every((note) => many.some((other) => keyOf(other) === keyOf(note)))

// How often each mistake was made on an item, those that were part of a larger
// one included: an E♭ heard alone and one in a C min7 are two E♭s.
function timesMade(
  counts: Readonly<Record<string, WrongCount>>,
): { key: string; times: number }[] {
  const made = Object.entries(counts).flatMap(([key, { times }]) => {
    const wrong = parseWrongNotes(key)
    return wrong === null ? [] : [{ key, wrong, times }]
  })
  const keys = made.flatMap(({ key, wrong }) => [key, ...wrong.map(keyOf)])
  return [...new Set(keys)].map((key) => ({
    key,
    times: made
      .filter(({ wrong }) => within(parseWrongNotes(key) ?? [], wrong))
      .reduce((sum, { times }) => sum + times, 0),
  }))
}

// One shared by several roots of a type is said once, about the type.
function everyHabit(all: WrongNotes): Habit[] {
  const byType = new Map<string, { item: string; times: number }[]>()
  for (const [item, counts] of Object.entries(all)) {
    for (const { key, times } of timesMade(counts)) {
      const shared = `${typeOf(item)}|${key}`
      byType.set(shared, [...(byType.get(shared) ?? []), { item, times }])
    }
  }
  return [...byType].flatMap(([shared, on]): Habit[] => {
    const wrong = parseWrongNotes(shared.split('|')[1] ?? '') ?? []
    return on.length >= HABIT_TIMES
      ? [
          {
            items: on.map(({ item }) => item),
            wrong,
            times: on.reduce((sum, { times }) => sum + times, 0),
          },
        ]
      : on
          .filter(({ times }) => times >= HABIT_TIMES)
          .map(({ item, times }) => ({ items: [item], wrong, times }))
  })
}

// Every habit worth telling, the most frequent first. Part of a larger one goes
// without saying, unless it is a habit apart from it too.
export function habitsIn(all: WrongNotes): Habit[] {
  const habits = everyHabit(all)
  return habits
    .filter(
      (habit) =>
        !habits.some(
          (larger) =>
            larger.wrong.length > habit.wrong.length &&
            habit.items.every((item) => larger.items.includes(item)) &&
            within(habit.wrong, larger.wrong) &&
            habit.times - larger.times < HABIT_TIMES,
        ),
    )
    .sort((a, b) => b.times - a.times || b.items.length - a.items.length)
}

// Was this habit played, all of it?
const isIn = (habit: Habit, item: string, wrong: readonly WrongNote[]) =>
  habit.items.includes(item) && within(habit.wrong, wrong)

// Is there anything of it in what was played?
const touches = (habit: Habit, item: string, wrong: readonly WrongNote[]) =>
  habit.items.includes(item) &&
  habit.wrong.some((note) => within([note], wrong))

const touchesOther = (habit: Habit, other: Habit) =>
  habit.items.some((item) => touches(other, item, habit.wrong))

// ---- in words -------------------------------------------------------------

// How a chord's root is written where the habit is told (§3.5).
export type SpellRoot = (root: PitchClass) => NoteSpelling

// The item as the chord or scale it is, or null for a type the app has dropped.
function itemOf(item: string): Chord | Scale | null {
  const scale = itemSide(item) === 'scales'
  const combo = parseComboKey(`${item}:${scale ? 'up-1' : 'any'}`)
  if (combo === null) return null
  return isScaleCombo(combo)
    ? { root: combo.root, type: getScaleType(combo.scaleTypeId) }
    : { root: combo.root, type: getChordType(combo.typeId) }
}

const isScale = (item: Chord | Scale): item is Scale => 'family' in item.type

// Can this wrong note have been made on this item? For what was saved.
export function isWrongNoteOf(item: string, note: WrongNote): boolean {
  const asked = itemOf(item)
  if (asked === null || Math.abs(stepOf(note)) > MAX_STEP) return false
  const has = (tone: number) =>
    asked.type.intervals.some(({ semitones }) => pitchClass(semitones) === tone)
  if (note.right === note.played || has(note.played)) return false
  return (
    has(note.right) || (!isScale(asked) && PLAIN_STEPS.includes(note.right))
  )
}

// A pattern's 2, 4 and 6 over a chord without them (§3.3).
const PLAIN_STEPS = [2, 5, 9]

function toneOf(asked: Chord | Scale, tone: number) {
  return (
    asked.type.intervals.find(
      ({ semitones }) => pitchClass(semitones) === tone,
    ) ?? {
      semitones: tone,
      degree: MAJOR_SCALE_SEMITONES.findIndex((s) => s === tone) + 1,
    }
  )
}

function spellRight(
  asked: Chord | Scale,
  tone: number,
  root: NoteSpelling,
): NoteSpelling {
  if (isScale(asked)) {
    const at = asked.type.intervals.findIndex((i) => i.semitones === tone)
    return spellScale(asked)[at] ?? spellRoot(asked.root + tone)
  }
  return spellChordTone(root, toneOf(asked, tone))
}

const listed = (parts: readonly string[]) =>
  parts.length < 2
    ? parts.join('')
    : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`

export interface HabitWords {
  // "C maj", "maj chords", "harmonic minor scales".
  name: string
  // After "you play": "E♭ where E belongs", "the 3rd a half step low", "D maj".
  plays: string
  // The chord that makes, where that doesn't say: "C min", "min".
  chord: string | null
  // To keep in mind before playing: "E, not E♭".
  reminder: string
  // On making it again, without giving the right note away: "You keep playing
  // E♭ here".
  again: string
}

export function habitWords(
  habit: Habit,
  rootSpelling: SpellRoot = spellRoot,
): HabitWords | null {
  const asked = itemOf(habit.items[0] ?? '')
  if (asked === null) return null
  return habit.items.length > 1
    ? typeWords(asked, habit.wrong)
    : itemWords(asked, habit.wrong, rootSpelling)
}

// Another chord's root, with the flats or sharps the asked one is written in:
// D♯ min beside F♯ maj.
function rootBeside(
  other: Chord,
  asked: Chord,
  root: NoteSpelling,
  rootSpelling: SpellRoot,
): NoteSpelling {
  if (other.root === asked.root) return root
  const lean = Math.sign(
    spellChord(asked, root).reduce((sum, tone) => sum + tone.accidental, 0),
  )
  return (
    chordRootNames(other).find(({ accidental }) => accidental === lean) ??
    rootSpelling(other.root)
  )
}

function itemWords(
  asked: Chord | Scale,
  wrong: readonly WrongNote[],
  rootSpelling: SpellRoot,
): HabitWords {
  const root = rootSpelling(asked.root)
  const right = wrong.map((note) => spellRight(asked, note.right, root))
  const other = isScale(asked) ? null : chordPlayed(asked, wrong)
  const otherRoot =
    isScale(asked) || other === null
      ? null
      : rootBeside(other, asked, root, rootSpelling)
  const beside = wrong.map((note, i) =>
    spellBeside(right[i] ?? root, stepOf(note)),
  )
  // A black key goes by its name in the chord it makes: B♭ in F sus4.
  const tones = other && otherRoot ? spellChord(other, otherRoot) : []
  const played = listed(
    beside.map((note) =>
      formatSpelling(
        (note.accidental !== 0 &&
          tones.find(
            (t) => t.pc === note.pc && Math.abs(t.accidental) === 1,
          )) ||
          note,
      ),
    ),
  )
  const belongs = listed(right.map(formatSpelling))
  const chord = other && otherRoot && chordDisplayName(other, otherRoot)
  const name = isScale(asked)
    ? scaleDisplayName(asked)
    : chordDisplayName(asked, root)
  // Three notes off is another chord altogether.
  if (wrong.length > 2 && chord !== null) {
    return {
      name,
      plays: chord,
      chord: null,
      reminder: `not ${chord}`,
      again: `You keep playing ${chord} here`,
    }
  }
  return {
    name,
    plays: `${played} where ${belongs} ${wrong.length > 1 ? 'belong' : 'belongs'}`,
    chord,
    reminder: `${belongs}, not ${played}`,
    again: `You keep playing ${played} here`,
  }
}

function typeWords(
  asked: Chord | Scale,
  wrong: readonly WrongNote[],
): HabitWords {
  const name = isScale(asked)
    ? `${asked.type.name}${asked.type.family === 'scale' ? ' scale' : ''}s`
    : `${asked.type.id} chords`
  const degrees = (notes: readonly WrongNote[]) =>
    listed(
      notes.map(({ right }) => {
        const { degree } = toneOf(asked, right)
        return `the ${degreeName(degree)}`
      }),
    )
  // Notes off by the same step are said together.
  const steps = [...new Set(wrong.map(stepOf))].map((step) => ({
    step,
    notes: wrong.filter((note) => stepOf(note) === step),
  }))
  const off = (step: number) =>
    `a ${Math.abs(step) === 1 ? 'half' : 'whole'} step ${step < 0 ? 'low' : 'high'}`
  const other = isScale(asked) ? null : chordPlayed(asked, wrong)
  return {
    name,
    plays: `${listed(steps.map(({ step, notes }) => `${degrees(notes)} ${off(step)}`))}`,
    chord: other !== null && other.root === asked.root ? other.type.id : null,
    reminder: listed(
      steps.map(
        ({ step, notes }) => `${degrees(notes)}, which you play ${off(step)}`,
      ),
    ),
    again: `You keep missing ${degrees(wrong)} in ${name}`,
  }
}

// ---- one session ----------------------------------------------------------

// For the Report (§7.4): the habits that came up in the session, and those it
// ended.
export interface ReportWrongNotes {
  habits: readonly HabitWords[]
  fixed: readonly HabitWords[]
}

// Follows a session's prompts: what its first miss was, what to say about it,
// and what to save on the ✔.
export class WrongNoteWatch {
  readonly #source: WrongNotesSource
  #now: WrongNote[] = []
  readonly #made: { item: string; wrong: readonly WrongNote[] }[] = []
  #fixed: Habit[] = []

  constructor(source: WrongNotesSource) {
    this.#source = source
  }

  promptShown(): void {
    this.#now = []
  }

  // Wrong notes just read off the prompt on screen. What to say now, if this
  // is a habit.
  noted(
    item: string,
    wrong: readonly WrongNote[],
    rootSpelling?: SpellRoot,
  ): string | null {
    // A run may meet the same right note twice.
    const fresh = wrong.filter(
      ({ right }) => !this.#now.some((note) => note.right === right),
    )
    this.#now = [...this.#now, ...fresh]
    const all = countRep(this.#source.all(), item, this.#now, false)
    const [habit] = everyHabit(all)
      .filter((each) => isIn(each, item, wrong))
      .sort((a, b) => b.wrong.length - a.wrong.length || b.times - a.times)
    if (habit === undefined) return null
    return habitWords(habit, rootSpelling)?.again ?? null
  }

  // The prompt's ✔: `right` when it took one try.
  repDone(item: string, right: boolean): void {
    const wrong = this.#now
    const before = this.#source.all()
    const all = countRep(before, item, wrong, right)
    if (all === before) return
    this.#source.save(all)
    const left = habitsIn(all)
    if (wrong.length > 0) {
      this.#made.push({ item, wrong })
      // One made again isn't fixed after all, nor is a type on another root.
      this.#fixed = this.#fixed.filter(
        (habit) =>
          !touches(habit, item, wrong) &&
          !left.some((other) => touchesOther(habit, other)),
      )
      return
    }
    this.#fixed.push(
      ...habitsIn(before).filter(
        (habit) =>
          habit.items.includes(item) &&
          !left.some((other) => touchesOther(habit, other)),
      ),
    )
  }

  // The habits among these items, for the Ready? panel (§7.3).
  watchFor(items: ReadonlySet<string>, rootSpelling?: SpellRoot): HabitWords[] {
    return inWords(
      habitsIn(this.#source.all()).filter((habit) =>
        habit.items.some((item) => items.has(item)),
      ),
      rootSpelling,
    )
  }

  report(rootSpelling?: SpellRoot): ReportWrongNotes | null {
    const habits = inWords(
      habitsIn(this.#source.all()).filter((habit) =>
        this.#made.some(({ item, wrong }) => isIn(habit, item, wrong)),
      ),
      rootSpelling,
    )
    const fixed = inWords(this.#fixed, rootSpelling)
    return habits.length + fixed.length > 0 ? { habits, fixed } : null
  }
}

function inWords(
  habits: readonly Habit[],
  rootSpelling?: SpellRoot,
): HabitWords[] {
  return habits
    .flatMap((habit) => habitWords(habit, rootSpelling) ?? [])
    .slice(0, HABITS_SHOWN)
}
