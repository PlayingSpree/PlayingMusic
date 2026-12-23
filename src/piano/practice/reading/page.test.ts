import { describe, expect, it } from 'vitest'
import {
  barAccidentals,
  barTicks,
  HANDS,
  keySignatureAlterations,
  spotsOf,
  staffStep,
  type Score,
  type ScoreEvent,
} from '../../theory'
import {
  HIGHEST_NOTE,
  LOWEST_NOTE,
  MAX_HAND_SPAN,
  READING_LEVELS,
  readingLevel,
} from './levels'
import { generatePage, newSeed, seededRng } from './page'

const SEEDS = 1000
const pagesOf = (level: number, count = SEEDS) =>
  Array.from({ length: count }, (_, seed) => generatePage(level, seed * 7919))

const midis = (events: readonly ScoreEvent[]) =>
  events.flatMap((event) => event.notes.map((note) => note.midi))

const handNotes = (score: Score, hand: 'rh' | 'lh') =>
  score.bars.flatMap((bar) => midis(bar[hand]))

const alterations = (score: Score) => [
  ...keySignatureAlterations(score.signature).values(),
]
const signatureSize = (score: Score) =>
  alterations(score).filter((a) => a !== 0).length

describe.each(READING_LEVELS.map((spec) => spec.level))(
  'pages at level %i',
  (level) => {
    const spec = readingLevel(level)
    const pages = pagesOf(level)
    const scores = pages.map((page) => page.score)

    // Counted rather than expected one by one: there are millions of notes.
    const broken = (check: (score: Score) => boolean) =>
      pages.filter((page) => !check(page.score)).map((page) => page.seed)

    it('fills every bar of both hands, and has the level’s bars', () => {
      const full = (score: Score) =>
        score.bars.length === spec.bars &&
        score.bars.every((bar) =>
          HANDS.every(
            (hand) =>
              bar[hand].reduce((sum, e) => sum + e.ticks, 0) ===
              barTicks(score.time),
          ),
        )
      expect(broken(full)).toEqual([])
    })

    it('stays in range and on 49 keys', () => {
      const inRange = (score: Score) =>
        HANDS.every((hand) => {
          const range = hand === 'rh' ? spec.right : spec.left
          return handNotes(score, hand).every(
            (midi) =>
              midi >= Math.max(range.low, LOWEST_NOTE) &&
              midi <= Math.min(range.high, HIGHEST_NOTE),
          )
        })
      expect(broken(inRange)).toEqual([])
    })

    it('keeps each chord in reach of a hand, low to high', () => {
      const inReach = (score: Score) =>
        score.bars.every((bar) =>
          [...bar.rh, ...bar.lh].every(({ notes }) => {
            const span = (notes.at(-1)?.midi ?? 0) - (notes[0]?.midi ?? 0)
            const rising = notes.every(
              (note, i) => i === 0 || note.midi > (notes[i - 1]?.midi ?? 0),
            )
            return rising && span <= MAX_HAND_SPAN
          }),
        )
      expect(broken(inReach)).toEqual([])
    })

    it('never crosses the hands', () => {
      const apart = (score: Score) =>
        spec.hands !== 'together' ||
        Math.min(...handNotes(score, 'rh')) >
          Math.max(...handNotes(score, 'lh'))
      expect(broken(apart)).toEqual([])
    })

    it('spells every note in its key, but for raised ones', () => {
      const natural = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
      const spelled = (score: Score) => {
        const own = keySignatureAlterations(score.signature)
        return spotsOf(score).every(({ notes }) =>
          notes.every(({ note }) => {
            const extra = note.accidental - (own.get(note.letter) ?? 0)
            return (
              (extra === 0 || (extra === 1 && spec.accidentals > 0)) &&
              Math.abs(note.accidental) <= 1 &&
              note.midi ===
                12 * (note.octave + 1) + natural[note.letter] + note.accidental
            )
          }),
        )
      }
      expect(broken(spelled)).toEqual([])
    })

    it('moves the melody only as far as the level allows', () => {
      const smooth = (score: Score) => {
        if (spec.hands === 'turns') return true // the hands start apart
        const hand = handNotes(score, 'rh').length > 0 ? 'rh' : 'lh'
        const line = score.bars
          .flatMap((bar) => bar[hand])
          .map((event) => event.notes.at(-1))
          .filter((note) => note !== undefined)
          .map(staffStep)
        return line
          .slice(1)
          .every(
            (step, i) => (spec.moves[Math.abs(step - (line[i] ?? 0))] ?? 0) > 0,
          )
      }
      expect(broken(smooth)).toEqual([])
    })

    it('ends on the tonic', () => {
      const closed = ({ bars, signature }: Score) => {
        const last = HANDS.flatMap((hand) => bars.at(-1)?.[hand] ?? [])
          .filter((event) => event.notes.length > 0)
          .map((event) => event.notes.at(-1)?.pc)
        return last.some(
          (pc) => pc === signature.pc || pc === (signature.pc + 9) % 12,
        )
      }
      expect(broken(closed)).toEqual([])
    })

    it('gives the same page for the same seed, and another for another', () => {
      expect(pagesOf(level, 20)).toEqual(pages.slice(0, 20))
      const different = new Set(scores.map((score) => JSON.stringify(score)))
      expect(different.size).toBeGreaterThan(level === 1 ? 700 : 990)
    })
  },
)

describe('what each level adds', () => {
  const share = (level: number, has: (score: Score) => boolean) => {
    const pages = pagesOf(level, 300)
    return pages.filter((page) => has(page.score)).length / pages.length
  }
  const events = (score: Score) =>
    score.bars.flatMap((bar) => [...bar.rh, ...bar.lh])
  const ticks =
    (...lengths: number[]) =>
    (score: Score) =>
      events(score).some((e) => e.notes.length > 0 && lengths.includes(e.ticks))
  const chords = (size: number) => (score: Score) =>
    events(score).some((event) => event.notes.length >= size)
  const bothHands = (score: Score) =>
    HANDS.every((hand) => handNotes(score, hand).length > 0)
  const accidentals = (score: Score) =>
    score.bars.some((bar) =>
      HANDS.some((hand) =>
        barAccidentals(bar[hand], score.signature)
          .flat()
          .some((glyph) => glyph !== null),
      ),
    )

  it('keeps to one hand until level 3', () => {
    expect(share(1, bothHands)).toBe(0)
    expect(share(2, bothHands)).toBe(0)
    expect(share(3, bothHands)).toBe(1)
  })

  it('brings in shorter notes', () => {
    expect(share(3, ticks(6))).toBe(0)
    expect(share(4, ticks(6))).toBe(1)
    expect(share(6, ticks(18))).toBe(0)
    expect(share(7, ticks(18))).toBe(1)
    expect(share(9, ticks(3))).toBe(0)
    expect(share(10, ticks(3))).toBe(1)
  })

  it('brings in chords', () => {
    expect(share(6, chords(2))).toBe(0)
    expect(share(7, chords(2))).toBe(1)
    expect(share(8, chords(3))).toBe(0)
    expect(share(9, chords(3))).toBe(1)
  })

  it('brings in signatures and accidentals', () => {
    const size = (level: number, min: number, max: number) =>
      share(level, (score) => {
        const n = signatureSize(score)
        return n >= min && n <= max
      })
    expect(size(3, 0, 0)).toBe(1)
    expect(size(5, 0, 1)).toBe(1)
    expect(size(7, 0, 2)).toBe(1)
    expect(size(9, 0, 3)).toBe(1)
    expect(size(10, 4, 5)).toBe(1)
    expect(share(7, accidentals)).toBe(0)
    expect(share(8, accidentals)).toBeGreaterThan(0.99)
  })
})

describe('seeds', () => {
  it('draws the same numbers for the same seed, all in [0, 1)', () => {
    const [a, b] = [seededRng(42), seededRng(42)]
    for (let i = 0; i < 1000; i++) {
      const value = a()
      expect(value).toBe(b())
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
  })

  it('makes a whole 32-bit seed', () => {
    expect(newSeed(() => 0)).toBe(0)
    expect(newSeed(() => 0.999999999999)).toBeLessThan(2 ** 32)
  })
})
