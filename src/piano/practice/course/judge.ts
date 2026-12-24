import { pitchClass, type Hand, type PitchClass } from '../../theory'
import type { CourseChord } from './chords'
import { toneSpelling, type LaidNote } from './layOut'
import type { Play, ShapePart } from './patterns'
import { askedBottom } from './shapes'
import { allowanceFor, DELIVERY_MS, ROLL_MS } from './timing'

// Judges playing to a rhythm (PIANO.md §6.11). A bar is a list of moments, each
// asking something of one hand or both, and a key pressed goes to the nearest
// moment that wants it. MIDI doesn't say which hand pressed a key, so the hands
// are told apart by what they play: the left hand's note lies below the rest.
// Times are on any clock, as long as it is one.

export type HandState = 'waiting' | 'on' | 'early' | 'late' | 'missed'

export interface HandMark {
  play: Play
  chord: CourseChord
  state: HandState
  optional: boolean
}

// One column of the beat grid.
export interface MomentMark {
  count: number // from the bar's start, 0 is count 1
  rh: HandMark | null
  lh: HandMark | null
}

export interface Slip {
  // 'shape' is the right chord in another shape than the one asked for.
  kind: 'early' | 'late' | 'missed' | 'shape' | 'wrong' | 'extra'
  hand: Hand | null // null for a key that belongs to neither
  count: number
}

export interface Verdict {
  bar: number
  asks: boolean // false for a bar with nothing that has to be played
  right: boolean // the right hand alone was clean
  both: boolean
  slips: readonly Slip[] // in the order of the bar
}

export interface JudgedBar {
  at: number // ms, its first count
  countMs: number
  counts: number
  notes: readonly LaidNote[] // `at` in counts from the bar's start
  // From this count on, the chord's own notes are welcome at any time.
  freeFrom?: number
  // And these in the whole bar, for a hand that plays a tune.
  freeNotes?: ReadonlySet<PitchClass>
}

type Ask = Pick<
  LaidNote,
  'play' | 'or' | 'rolled' | 'optional' | 'asWritten'
> & {
  chord: CourseChord
  tones: Tones
}

// What of a chord counts.
interface Tones {
  all: ReadonlySet<PitchClass>
  size: number // of the chord itself
  // Any one of these sets is the whole chord. The root is left out where the
  // left hand has it.
  whole: readonly (readonly PitchClass[])[]
  bottom: PitchClass | null // the right hand's lowest, where a shape is asked
}

interface Moment {
  bar: number
  count: number
  at: number
  rh: Ask | null
  lh: Ask | null
  onTime: number
  reach: number
  lateReach: number // further for a rolled chord
  notes: Map<number, number> // the keys that went to it, and how far off
}

// The right hand's chord as last played, whatever its inversion.
interface Shape {
  chord: CourseChord | null
  low: number | null
  high: number | null
  // Its lowest note was heard as part of the whole chord, so nothing else will
  // do for it.
  sure: boolean
}

interface HandReading {
  done: boolean
  off: number // of its worst note
}

interface Reading {
  rh: HandReading
  lh: HandReading
  shape: Shape
}

// A key that went to no moment.
interface Stray {
  count: number
  kind: 'wrong' | 'extra'
  note: number
  at: number
}

interface Bar extends JudgedBar {
  index: number
  strays: Stray[]
}

const NO_SHAPE: Shape = { chord: null, low: null, high: null, sure: false }
const NOT_PLAYED: HandReading = { done: false, off: 0 }
// An octave. A bass closer than this to notes that are missing it was one of
// them: C E G in one hand is a chord without a left hand.
const HAND_SPAN = 12

function tonesOf(chord: CourseChord): Tones {
  const pcs = (list: readonly { semitones: number }[]) =>
    list.map(({ semitones }) => pitchClass(chord.root.pc + semitones))
  const own = pcs([...chord.chord.type.intervals, ...(chord.added ?? [])])
  const also = pcs(chord.alsoRight ?? [])
  const rootBelow = chord.bass.pc === chord.root.pc
  // A shape is only a shape with all of its notes.
  const needed =
    rootBelow && !chord.shape ? own.filter((pc) => pc !== chord.root.pc) : own
  return {
    all: new Set([...own, ...also, chord.bass.pc]),
    size: own.length,
    whole: also.length > 0 ? [needed, also] : [needed],
    bottom: askedBottom(chord),
  }
}

const askedPcs = (ask: Ask, hand: Hand): PitchClass[] =>
  typeof ask.play === 'string'
    ? [...ask.tones.all]
    : ask.play.map((tone) => toneSpelling(tone, ask.chord, hand).pc)

const partsOf = ({ play, or }: Ask): ShapePart[] =>
  typeof play === 'string' ? (or ? [play, or] : [play]) : []

export class CourseJudge {
  private readonly bars: Bar[] = []
  private moments: Moment[] = []
  // The shape before the first moment kept.
  private before: Shape = NO_SHAPE
  private now = -Infinity
  private lastAt = -Infinity
  private readings: Reading[] = []
  private closed = 0 // how many bars are over
  // Goes up with everything that may change what the screen shows.
  version = 0

  add(bar: JudgedBar): void {
    const index = this.bars.length
    this.bars.push({ ...bar, index, strays: [] })
    const byCount = new Map<number, LaidNote[]>()
    for (const note of bar.notes) {
      byCount.set(note.at, [...(byCount.get(note.at) ?? []), note])
    }
    const ask = (notes: readonly LaidNote[], hand: Hand): Ask | null => {
      const note = notes.find((n) => n.hand === hand)
      return note ? { ...note, tones: tonesOf(note.chord) } : null
    }
    for (const [count, notes] of [...byCount].sort(([a], [b]) => a - b)) {
      this.moments.push({
        bar: index,
        count,
        at: bar.at + count * bar.countMs,
        rh: ask(notes, 'rh'),
        lh: ask(notes, 'lh'),
        onTime: 0,
        reach: 0,
        lateReach: 0,
        notes: new Map(),
      })
    }
    this.measure()
  }

  // Allowances hang on the neighbours, and the last bar gets one with the next.
  private measure(): void {
    this.moments.forEach((moment, i) => {
      const { at } = moment
      const previous = this.moments[i - 1]?.at ?? this.lastAt
      const next = this.moments[i + 1]?.at ?? Infinity
      const { onTime, reach } = allowanceFor(Math.min(at - previous, next - at))
      const nextRight = this.moments.slice(i + 1).find((m) => m.rh)?.at
      Object.assign(moment, {
        onTime,
        reach,
        lateReach: moment.rh?.rolled
          ? Math.max(reach, Math.min(ROLL_MS, (nextRight ?? Infinity) - at))
          : reach,
      })
    })
  }

  press(note: number, at: number): void {
    const nearest = this.nearest(at)
    if (nearest === undefined) return
    const near = Math.abs(at - nearest.at) <= nearest.onTime
    const already = nearest.notes.get(note)
    // A key that bounced.
    if (near && already !== undefined) {
      if (Math.abs(already) <= nearest.onTime) return
    }
    const target = this.targetOf(note, at)
    if (target !== null) {
      const first = target.notes.get(note)
      if (first !== undefined && !this.isInTune(target, note)) {
        this.stray(note, target.at + first, 'extra')
      }
      target.notes.set(note, at - target.at)
      this.readings.length = Math.min(
        this.readings.length,
        this.moments.indexOf(target),
      )
      this.version++
      return
    }
    const pc = pitchClass(note)
    if (this.isWelcome(pc, at)) return
    // A tune may run ahead of the beat, also into the first bar.
    const around = [this.barAt(at), near ? this.bars[nearest.bar] : undefined]
    if (around.some((bar) => bar?.freeNotes?.has(pc))) return
    // One that never came until now still belongs to its own bar.
    const last = this.moments.findLastIndex((m) => m.at <= at)
    const meant = this.isOwed(last, note) ? this.moments[last] : near && nearest
    const bar = meant ? this.bars[meant.bar] : this.barAt(at)
    if (bar === undefined) return
    const inChord = (nearest.rh ?? nearest.lh)?.tones.all.has(pc) === true
    const kind = inChord || this.askedNear(pc, at) ? 'extra' : 'wrong'
    this.stray(note, at, kind, bar)
  }

  private stray(
    note: number,
    at: number,
    kind: Stray['kind'],
    bar = this.barAt(at),
  ) {
    if (bar === undefined) return
    // To the quarter of a count, to be read out.
    const count = Math.round((4 * (at - bar.at)) / bar.countMs) / 4
    bar.strays.push({ count: Math.max(0, count), kind, note, at })
    this.version++
  }

  private isInTune(moment: Moment, note: number): boolean {
    const tune = this.bars[moment.bar]?.freeNotes
    return tune?.has(pitchClass(note)) === true
  }

  // In a free bar, any note of the chord it has got to, or of the tune's.
  private isWelcome(pc: PitchClass, at: number): boolean {
    const bar = this.barAt(at)
    if (bar?.freeFrom === undefined) return false
    if (at < bar.at + bar.freeFrom * bar.countMs) return false
    if (bar.freeNotes?.has(pc)) return true
    const last = this.moments.findLast((m) => m.at <= at)
    return (last?.rh ?? last?.lh)?.tones.all.has(pc) === true
  }

  // Closes the moments that have gone by, and gives the bars that are over.
  advance(now: number): Verdict[] {
    const went = this.goneBy()
    this.now = Math.max(this.now, now)
    if (this.goneBy() !== went) this.version++
    const verdicts: Verdict[] = []
    for (;;) {
      const bar = this.bars[this.closed]
      if (bar === undefined || this.now < this.closesAt(bar)) return verdicts
      verdicts.push(this.verdictOf(bar))
      this.closed++
      // One closed bar stays, for what is still on the screen.
      this.forgetBefore(bar.index)
    }
  }

  // How many moments are past playing.
  private goneBy(): number {
    return this.moments.filter(
      ({ at, lateReach }) => this.now >= at + lateReach + DELIVERY_MS,
    ).length
  }

  private closesAt(bar: Bar): number {
    const last = this.moments.findLast((m) => m.bar === bar.index)
    const end = bar.at + bar.counts * bar.countMs
    return (
      Math.max(end, last === undefined ? end : last.at + last.lateReach) +
      DELIVERY_MS
    )
  }

  private forgetBefore(bar: number): void {
    const keep = this.moments.findIndex((m) => m.bar >= bar)
    if (keep <= 0) return
    this.before = this.shapeBefore(keep)
    this.lastAt = this.moments[keep - 1]?.at ?? this.lastAt
    this.moments = this.moments.slice(keep)
    this.readings = this.readings.slice(keep)
  }

  marks(bar: number): MomentMark[] {
    return this.moments.flatMap((moment, i) => {
      const reading = moment.bar === bar ? this.readingAt(i) : undefined
      if (reading === undefined) return []
      const mark = (hand: Hand): HandMark | null => {
        const ask = moment[hand]
        return (
          ask && {
            play: ask.play,
            chord: ask.chord,
            state: this.stateOf(moment, ask, reading[hand]),
            optional: ask.optional === true,
          }
        )
      }
      return [{ count: moment.count, rh: mark('rh'), lh: mark('lh') }]
    })
  }

  strays(bar: number): readonly { count: number; kind: 'wrong' | 'extra' }[] {
    return this.bars[bar]?.strays ?? []
  }

  private verdictOf(bar: Bar): Verdict {
    const marks = this.marks(bar.index)
    const slips: Slip[] = []
    let { strays } = bar
    for (const { count, ...hands } of marks) {
      for (const hand of ['rh', 'lh'] as const) {
        const mark = hands[hand]
        if (mark === null || mark.state === 'on') continue
        if (mark.state === 'waiting') continue
        const missed = hand === 'rh' && mark.state === 'missed'
        const other = missed ? this.otherShape(bar, count) : null
        if (other) strays = strays.filter((stray) => !other.includes(stray))
        slips.push({ kind: other ? 'shape' : mark.state, hand, count })
      }
    }
    // On one count, a wrong key is said before what it was played for.
    slips.unshift(
      ...strays.map(({ kind, count }) => ({ kind, hand: null, count })),
    )
    slips.sort((a, b) => a.count - b.count)
    return {
      bar: bar.index,
      asks: marks.some((m) => [m.rh, m.lh].some((h) => h && !h.optional)),
      right: slips.every(({ hand }) => hand === 'lh'),
      both: slips.length === 0,
      slips,
    }
  }

  // Where the right hand had the chord, but in another shape than was asked: the
  // keys that went astray for that alone. Null where it hadn't.
  private otherShape({ index, strays }: Bar, count: number): Stray[] | null {
    const moment = this.moments.find(
      (m) => m.bar === index && m.count === count,
    )
    if (!moment?.rh || moment.rh.tones.bottom === null) return null
    const own = strays.filter(
      ({ kind, at }) => kind === 'extra' && inReach(moment, at),
    )
    const notes = new Map(moment.notes)
    for (const { note, at } of own) notes.set(note, at - moment.at)
    const any = { ...moment.rh, tones: { ...moment.rh.tones, bottom: null } }
    return this.read({ ...moment, rh: any, notes }, NO_SHAPE).rh.done
      ? own
      : null
  }

  private stateOf(
    { at, onTime, lateReach }: Moment,
    ask: Ask,
    { done, off }: HandReading,
  ): HandState {
    if (done) {
      if (off < -onTime) return 'early'
      return off > (ask.rolled ? lateReach : onTime) ? 'late' : 'on'
    }
    const over = this.now >= at + lateReach + DELIVERY_MS
    return over && !ask.optional ? 'missed' : 'waiting'
  }

  private barAt(at: number): Bar | undefined {
    const first = this.bars[0]
    if (first === undefined) return undefined
    // Trying the keys during a count-in is nobody's mistake.
    const { reach } = this.moments[0] ?? { reach: 0 }
    if (at < first.at - reach) return undefined
    const open = this.bars.slice(this.closed)
    const bar = open.findLast((b) => b.at <= at)
    // Before all of them: early for the first one, or in a bar that is over.
    return bar ?? (this.closed === 0 ? open[0] : undefined)
  }

  // Whether a hand of this moment hasn't played yet, and the note could be its.
  private isOwed(i: number, note: number): boolean {
    const moment = this.moments[i]
    const reading = this.readingAt(i)
    if (moment === undefined || reading === undefined) return false
    const lacks = (hand: Hand) => {
      const ask = moment[hand]
      if (ask === null || ask.optional || reading[hand].done) return false
      return askedPcs(ask, hand).includes(pitchClass(note))
    }
    // Of the left hand's two notes the other one may lie below.
    const pc = pitchClass(note)
    const others = (moment.lh ? askedPcs(moment.lh, 'lh') : []).filter(
      (other) => other !== pc,
    )
    const isLowest = [...moment.notes.keys()].every(
      (n) => n > note || others.includes(pitchClass(n)),
    )
    return lacks('rh') || (lacks('lh') && isLowest)
  }

  private nearest(at: number): Moment | undefined {
    return this.moments.reduce<Moment | undefined>(
      (best, moment) =>
        best && Math.abs(best.at - at) <= Math.abs(moment.at - at)
          ? best
          : moment,
      undefined,
    )
  }

  private askedNear(pc: PitchClass, at: number): boolean {
    return this.moments.some(
      (m) =>
        inReach(m, at) &&
        ((m.rh && askedPcs(m.rh, 'rh').includes(pc)) ||
          (m.lh && askedPcs(m.lh, 'lh').includes(pc))),
    )
  }

  // The nearest moment the key fits, given the shape in hand: first where it is
  // on time or just the note expected, then where it could be. Between two, it is
  // late for one still waiting for it before it is early for the next.
  private targetOf(note: number, at: number): Moment | null {
    let best: Moment | null = null
    let bestIsExpected = false
    let bestIsOwed = false
    this.moments.forEach((moment, i) => {
      if (!inReach(moment, at) || moment.bar < this.closed) return
      // Played for this moment already, unless this one is nearer.
      const already = moment.notes.get(note) ?? Infinity
      if (Math.abs(at - moment.at) >= Math.abs(already)) return
      if (this.isFill(moment, note, at)) return
      const fit = this.fits(moment, note, this.shapeBefore(i), at)
      if (fit === null) return
      // On time for this one, so no other can want it more.
      const onTime = Math.abs(at - moment.at) <= moment.onTime
      const expected = fit === 'expected' || onTime
      const closer =
        best === null || Math.abs(at - moment.at) < Math.abs(at - best.at)
      if (bestIsOwed && !onTime) return
      if (expected === bestIsExpected ? closer : expected) {
        best = moment
        bestIsExpected = expected
        bestIsOwed = expected && moment.at < at && this.isOwed(i, note)
      }
    })
    return best
  }

  private fits(
    moment: Moment,
    note: number,
    shape: Shape,
    at: number,
  ): 'expected' | 'possible' | null {
    const pc = pitchClass(note)
    const { rh, lh } = moment
    if (this.isFree(moment, rh, note, shape, at)) return null
    if (lh && askedPcs(lh, 'lh').includes(pc)) return 'expected'
    if (rh === null || !askedPcs(rh, 'rh').includes(pc)) return null
    const parts = partsOf(rh)
    if (parts.length === 0 || parts.includes('chord')) return 'expected'
    const { bottom } = rh.tones
    if (bottom !== null) {
      return parts.includes('lowest') === (pc === bottom) ? 'expected' : null
    }
    const known = sameChord(shape.chord, rh.chord) ? shape : NO_SHAPE
    const taken = [...moment.notes.keys()].filter(
      (n) => !(lh && askedPcs(lh, 'lh').includes(pitchClass(n))),
    )
    if (parts.includes('upper')) {
      if (known.low === null) return 'possible'
      if (note > known.low) return 'expected'
      return note === known.low ? null : 'possible'
    }
    if (taken.some((n) => pitchClass(n) !== pc)) return null
    if (known.low === null) return 'possible'
    if (pitchClass(known.low) === pc) return 'expected'
    return known.sure ? null : 'possible'
  }

  // In a free bar, the notes on the way to the next chord aren't that chord come
  // early.
  private isFill(moment: Moment, note: number, at: number): boolean {
    return (
      at < moment.at - moment.onTime && this.isWelcome(pitchClass(note), at)
    )
  }

  // And what comes after the chord is the player's own.
  private isFree(
    moment: Moment,
    rh: Ask | null,
    note: number,
    shape: Shape,
    at: number,
  ): boolean {
    if (at <= moment.at + moment.onTime) return false
    const freeFrom = this.bars[moment.bar]?.freeFrom
    const inTune = this.isInTune(moment, note)
    // A note only suggested to the left hand isn't late: this is the tune.
    if (rh === null) return inTune && moment.lh?.optional === true
    const inChord =
      freeFrom !== undefined &&
      moment.count >= freeFrom &&
      rh.tones.all.has(pitchClass(note))
    return (inTune || inChord) && this.read(moment, shape).rh.done
  }

  // Each moment's reading hangs on the shape the one before it left, so they are
  // kept up to the first that changed.
  private readingAt(i: number): Reading | undefined {
    while (this.readings.length <= i) {
      const moment = this.moments[this.readings.length]
      if (moment === undefined) return undefined
      this.readings.push(
        this.read(moment, this.shapeBefore(this.readings.length)),
      )
    }
    return this.readings[i]
  }

  private shapeBefore(i: number): Shape {
    return i === 0 ? this.before : (this.readingAt(i - 1)?.shape ?? NO_SHAPE)
  }

  // What the keys of a moment come to: the left hand's note, and the right
  // hand's part of the chord in the rest.
  private read(moment: Moment, before: Shape): Reading {
    const { rh, lh } = moment
    const notes = [...moment.notes.keys()].sort((a, b) => a - b)
    const chord = (rh ?? lh)?.chord ?? null
    const shape = sameChord(before.chord, chord)
      ? before
      : { ...NO_SHAPE, chord }
    const offOf = (list: readonly number[]) =>
      list
        .map((note) => moment.notes.get(note) ?? 0)
        .reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0)
    const played = (list: readonly number[]): HandReading => ({
      done: true,
      off: offOf(list),
    })

    const left = lh && leftNotes(lh, notes)
    if (rh === null) {
      const below =
        left &&
        lh &&
        // Single notes cross freely; a bass under chords doesn't.
        (shape.high === null || (left[0] ?? 0) < shape.high)
      return { rh: NOT_PLAYED, lh: below ? played(left) : NOT_PLAYED, shape }
    }
    if (left && lh) {
      const rest = notes.filter((note) => !left.includes(note))
      const right = readRight(rh, rest, shape)
      if (right && standsApart(notes, rest, left, rh)) {
        return { rh: played(rest), lh: played(left), shape: right }
      }
    }
    const right = readRight(rh, notes, shape)
    if (right) {
      // Close by, the tune may have the same note, which isn't this one early.
      const far = (note: number) => Math.abs(moment.notes.get(note) ?? 0)
      const nearest = Math.min(...notes.map(far))
      const own = notes.filter(
        (note) => far(note) === nearest || !this.isInTune(moment, note),
      )
      return { rh: played(own), lh: NOT_PLAYED, shape: right }
    }
    // The left hand came and the right one didn't, or not whole.
    return {
      rh: NOT_PLAYED,
      lh: left && lh ? played(left) : NOT_PLAYED,
      shape,
    }
  }
}

// The keys held against one chord in both hands, with no clock: whether they are
// it, which of them aren't in it, and whether only the shape is another.
export function readChord(
  held: Iterable<number>,
  chord: CourseChord,
): { right: boolean; wrong: readonly number[]; otherShape: boolean } {
  const notes = [...held].sort((a, b) => a - b)
  const tones = tonesOf(chord)
  const wrong = notes.filter((note) => !tones.all.has(pitchClass(note)))
  const rh: Ask = { play: 'chord', chord, tones }
  const lh: Ask = { play: [{ tone: 'root', octave: 0 }], chord, tones }
  const left = leftNotes(lh, notes)
  if (left === null || wrong.length > 0) {
    return { right: false, wrong, otherShape: false }
  }
  const rest = notes.filter((note) => !left.includes(note))
  const isIt = (ask: Ask) =>
    readRight(ask, rest, NO_SHAPE) !== null &&
    standsApart(notes, rest, left, ask)
  const right = isIt(rh)
  const any = { ...rh, tones: { ...tones, bottom: null } }
  return { right, wrong, otherShape: !right && isIt(any) }
}

const inReach = (moment: Moment, at: number) =>
  at >= moment.at - moment.reach && at <= moment.at + moment.lateReach

function sameChord(a: CourseChord | null, b: CourseChord | null): boolean {
  return (
    a === b ||
    (a !== null &&
      b !== null &&
      a.root.pc === b.root.pc &&
      a.bass.pc === b.bass.pc &&
      a.chord.type === b.chord.type &&
      a.shape === b.shape)
  )
}

// The lowest of each note the left hand is asked for, or null without them all.
// Two have to lie as one hand holds them, the root at the bottom, or one could be
// the other hand's.
function leftNotes(ask: Ask, notes: readonly number[]): number[] | null {
  const found = askedPcs(ask, 'lh').map((pc) =>
    notes.find((note) => pitchClass(note) === pc),
  )
  if (!found.every((note) => note !== undefined)) return null
  const low = Math.min(...found)
  if (Math.max(...found) - low > HAND_SPAN) return null
  const onRoot = typeof ask.play !== 'string' && ask.play[0]?.tone === 'root'
  return onRoot && found[0] !== low ? null : found
}

// Whether the lowest note was the left hand's, and not the bottom of a chord
// played with one hand. The bass of a slash chord never is, however close: the
// right hand has the whole chord without it, root and all.
function standsApart(
  notes: readonly number[],
  rest: readonly number[],
  left: readonly number[],
  rh: Ask,
): boolean {
  if (typeof rh.play !== 'string') return true
  const span = (notes.at(-1) ?? 0) - (notes[0] ?? 0)
  if (span >= HAND_SPAN) return true
  const { root, bass } = rh.chord
  if (bass.pc !== root.pc && left.every((n) => pitchClass(n) === bass.pc)) {
    return rest.some((n) => pitchClass(n) === root.pc)
  }
  return left.every((note) => {
    const pc = pitchClass(note)
    return !rh.tones.all.has(pc) || rest.some((n) => pitchClass(n) === pc)
  })
}

// A shape is what one hand holds: a bass far below is no bottom of it. A note just
// an octave below the top can be either hand's, so it is taken as is right.
function inOneHand(notes: readonly number[], { tones }: Ask): number[] {
  const high = notes.at(-1) ?? 0
  const hand = notes.filter((note) => high - note <= HAND_SPAN)
  const low = hand[0] ?? high
  const isLeft = high - low === HAND_SPAN && pitchClass(low) !== tones.bottom
  return isLeft ? hand.slice(1) : hand
}

// The shape once this part of it is played, or null when it isn't.
function readRight(
  ask: Ask,
  notes: readonly number[],
  shape: Shape,
): Shape | null {
  const high = notes.at(-1)
  const own = ask.tones.bottom === null ? notes : inOneHand(notes, ask)
  const pcs = new Set(own.map(pitchClass))
  const low = own[0]
  if (low === undefined || high === undefined) return null
  if (typeof ask.play !== 'string') {
    const asked = askedPcs(ask, 'rh')
    // A set keeps the order its notes came in, here from the lowest up.
    const right = ask.asWritten
      ? asked.join() === [...pcs].join()
      : asked.every((pc) => pcs.has(pc))
    return right ? shape : null
  }
  const { whole, size, bottom } = ask.tones
  const missing = (extra?: PitchClass) =>
    Math.min(
      ...whole.map(
        (set) => set.filter((pc) => !pcs.has(pc) && pc !== extra).length,
      ),
    )
  const { chord } = ask
  // A chord with a note short may be its upper part, where that will do too.
  const parts = partsOf(ask)
  const upperToo = parts.includes('upper') && pcs.size < size
  for (const part of parts) {
    if (
      bottom !== null &&
      (pitchClass(low) === bottom) === (part === 'upper')
    ) {
      continue
    }
    if (part === 'chord' && missing() === 0 && !upperToo) {
      // A left hand's note come late isn't the bottom of this hand's shape.
      const lowest = own.find((note) => high - note <= HAND_SPAN) ?? low
      return { chord, low: lowest, high, sure: true }
    }
    if (part === 'lowest' && pcs.size === 1) {
      const isLow =
        shape.low === null ||
        bottom !== null ||
        pitchClass(shape.low) === pitchClass(low)
      if (isLow || !shape.sure) {
        return {
          chord,
          low,
          high: isLow ? shape.high : null,
          sure: isLow && shape.sure,
        }
      }
    }
    if (part === 'upper') {
      const known = shape.low
      const fits =
        bottom !== null
          ? !pcs.has(bottom) && missing(bottom) === 0
          : known === null
            ? missing() <= 1 && pcs.size < size
            : low > known && missing(pitchClass(known)) === 0
      if (fits) return { chord, low: known, high, sure: false }
    }
  }
  return null
}
