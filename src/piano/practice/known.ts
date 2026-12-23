// Show what I know (PIANO.md §5.5): finding the chords a player already knows
// in a preset, by asking each one once. Pure: which chord to ask next, what an
// answer means and when it is over. What it finds is saved through
// Pool.passKnown, and the clock and the keyboard are the store's.

import {
  chordPitchClasses,
  getChordType,
  getScaleType,
  scalePitchClasses,
} from '../theory'
import { isScaleCombo, type Combo } from './combos'
import { poolChordKey } from './progress'
import { GRADE_TIME_MS, gradeScaleOf } from './stats'

// How long a chord waits to be played, for a chord; a scale gets it times its
// grade multiplier. Right within it, at the first try, is known.
export const KNOWN_WITHIN_MS = GRADE_TIME_MS.C

export function knownWithinMs(key: string): number {
  return KNOWN_WITHIN_MS * gradeScaleOf(key)
}

// How long one round asks, checked between chords.
export const SHOW_ROUND_MS = 120_000

// Misses in a row that let a chord type go. Its easiest ones came first, so the
// rest are not worth the wait.
export const TYPE_MISSES = 2

// Misses that end it all while nothing has been right yet.
export const COLD_MISSES = 4

// How many others come before a missed chord is asked again.
export const AGAIN_AFTER = 3

// One chord to ask: every combo the preset has of it, each of which has to be
// right, as passing takes the worst of them (§5.1).
export interface KnownItem {
  key: string
  typeId: string
  combos: readonly Combo[]
}

const BLACK_KEYS = new Set([1, 3, 6, 8, 10])

function blackKeys(combo: Combo): number {
  const notes = isScaleCombo(combo)
    ? scalePitchClasses({
        root: combo.root,
        type: getScaleType(combo.scaleTypeId),
      })
    : chordPitchClasses({ root: combo.root, type: getChordType(combo.typeId) })
  return notes.filter((pc) => BLACK_KEYS.has(pc)).length
}

// These chords of a pool, easiest first: the fewest black keys, then the
// unlock order. The unlock order alone won't do, since by default it is
// chromatic, with C♯ second.
export function knownItems(
  chordOrder: readonly string[],
  combos: readonly Combo[],
  keys: ReadonlySet<string>,
): KnownItem[] {
  const byKey = new Map<string, Combo[]>()
  for (const combo of combos) {
    const key = poolChordKey(combo)
    if (keys.has(key)) byKey.set(key, [...(byKey.get(key) ?? []), combo])
  }
  return chordOrder
    .flatMap((key) => {
      const [first, ...rest] = byKey.get(key) ?? []
      if (first === undefined) return []
      return {
        key,
        typeId: isScaleCombo(first) ? first.scaleTypeId : first.typeId,
        combos: [first, ...rest],
        black: blackKeys(first),
      }
    })
    .sort((a, b) => a.black - b.black)
    .map(({ key, typeId, combos }) => ({ key, typeId, combos }))
}

interface Asking {
  item: KnownItem
  combo: number // the one of its combos up now
  again: boolean
}

interface TypeRun {
  asked: number
  right: number
  missesInRow: number
}

export class KnownFinder {
  readonly #types = new Map<string, TypeRun>()
  #fresh: KnownItem[]
  // Missed once, with how many had been asked by then.
  #missed: (Asking & { at: number })[] = []
  #current: Asking | null = null
  #known: string[] = []
  #misses = 0
  #asked = 0

  constructor(items: readonly KnownItem[]) {
    this.#fresh = [...items]
    for (const { typeId } of items) {
      this.#types.set(typeId, { asked: 0, right: 0, missesInRow: 0 })
    }
  }

  // The chords shown so far, in the order they were.
  get known(): readonly string[] {
    return this.#known
  }

  // The combo to ask now, the same one until it is answered; null when
  // nothing is left that is worth asking.
  current(): Combo | null {
    this.#current ??= this.#pick()
    return this.#current?.item.combos[this.#current.combo] ?? null
  }

  answer(right: boolean): void {
    const asking = this.#current
    if (asking === null) return
    this.#current = null
    const type = this.#type(asking.item)
    if (!right) {
      this.#misses += 1
      type.missesInRow += 1
      if (!asking.again) this.#missed.push({ ...asking, at: this.#asked })
      return
    }
    type.missesInRow = 0
    if (asking.combo + 1 < asking.item.combos.length) {
      this.#current = { ...asking, combo: asking.combo + 1 }
      return
    }
    type.right += 1
    this.#known.push(asking.item.key)
  }

  #type(item: KnownItem): TypeRun {
    return (
      this.#types.get(item.typeId) ?? { asked: 0, right: 0, missesInRow: 0 }
    )
  }

  #pick(): Asking | null {
    if (this.#known.length === 0 && this.#misses >= COLD_MISSES) return null
    const fresh = this.#nextFresh()
    const again = this.#nextAgain(fresh === null)
    const next =
      again ?? (fresh === null ? null : { item: fresh, combo: 0, again: false })
    if (next === null) return null
    this.#asked += 1
    if (again === null) {
      this.#fresh = this.#fresh.filter((item) => item !== next.item)
      this.#type(next.item).asked += 1
    } else {
      this.#missed = this.#missed.filter(({ item }) => item !== next.item)
    }
    return next
  }

  // The easiest one left of the type asked least, so the types take turns.
  #nextFresh(): KnownItem | null {
    let best: KnownItem | null = null
    for (const item of this.#fresh) {
      const type = this.#type(item)
      if (type.missesInRow >= TYPE_MISSES) continue
      if (best === null || type.asked < this.#type(best).asked) best = item
    }
    return best
  }

  // A slip comes back once, after a few others or when there are none left.
  // Where nothing of its type was right it was no slip, unless nothing at all
  // has been right: then it may be a cold start. Of a type let go only the first
  // comes back, and the rest if that one is right.
  #nextAgain(now: boolean): Asking | null {
    const due = this.#missed.find(
      ({ item, at }) =>
        (this.#type(item).right > 0 || this.#known.length === 0) &&
        this.#type(item).missesInRow <= TYPE_MISSES &&
        (now || this.#asked - at >= AGAIN_AFTER),
    )
    return due === undefined
      ? null
      : { item: due.item, combo: due.combo, again: true }
  }
}
