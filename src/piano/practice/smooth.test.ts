import { describe, expect, it } from 'vitest'
import { nearestShapes, rankShapes, type ChordTypeId } from '../theory'
import { comboKey, type ChordCombo, type Combo } from './combos'
import {
  ALL_TWELVE_DRILLS,
  FAMILY_DRILLS,
  SEVEN_MAJORS_DRILLS,
  SHAPE_VOICINGS,
} from './course'
import { Dealer } from './dealer'
import { poolChordKey } from './progress'
import { createPrompt } from './prompts'
import { DEFAULT_PRACTICE_SETTINGS } from './settings'
import { NO_HISTORY } from './stats'
import {
  changeLabel,
  smoothChain,
  smoothFollowers,
  smoothHint,
  smoothly,
  smoothMatches,
  smoothOffer,
  SMOOTH_WAIT_ROUNDS,
  SMOOTH_WANDER,
  startsAgain,
  type SmoothChain,
} from './smooth'

const combo = (root: number, typeId: ChordTypeId = 'maj'): ChordCombo => ({
  root,
  typeId,
  voicingId: 'any',
})
const MAJORS = Array.from({ length: 12 }, (_, root) => combo(root))
const all = (combos: readonly Combo[]) => new Set(combos.map(poolChordKey))
const held = (...notes: number[]) => new Set(notes)
const SETTINGS = DEFAULT_PRACTICE_SETTINGS

const seeded = (start: number) => {
  let seed = start
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32
    return seed / 2 ** 32
  }
}

const C_ROOT = [60, 64, 67]
const FROM_C = smoothChain(null, '0:maj', 'C maj', C_ROOT)
const asked = (root: number, from: typeof FROM_C | null = FROM_C) =>
  smoothly(createPrompt(combo(root)), from)

describe('what it deals', () => {
  it('is the passed chords, once each whatever voicings the preset lists', () => {
    const inversions = MAJORS.flatMap((c) => [
      { ...c, voicingId: 'first-inversion' },
      { ...c, voicingId: 'second-inversion' },
    ])
    const { combos, blocked } = smoothOffer(inversions, all(MAJORS.slice(0, 4)))
    expect(blocked).toBeNull()
    expect(combos).toEqual(
      MAJORS.slice(0, 4).map((c) => ({ ...c, smooth: true })),
    )
  })

  it('waits for three passed chords', () => {
    expect(smoothOffer(MAJORS, all(MAJORS.slice(0, 2)))).toEqual({
      combos: [],
      blocked: 'not-passed',
    })
  })

  it('leaves out chords wider than a hand, and says when none are left', () => {
    const wide = MAJORS.map((c) => ({ ...c, typeId: 'dom9' as const }))
    expect(smoothOffer(wide, all(wide)).blocked).toBe('too-few')
    expect(smoothOffer([...wide, ...MAJORS], all(MAJORS)).combos).toHaveLength(
      12,
    )
  })

  it('counts chords with the same notes once', () => {
    const augmented = [0, 4, 8].map((root) => combo(root, 'aug'))
    expect(smoothOffer(augmented, all(augmented)).blocked).toBe('too-few')
  })
})

describe('the answer', () => {
  it('is the nearest shape, with or without a bass under it', () => {
    const f = asked(5)
    expect(f.example).toEqual([60, 65, 69])
    expect(changeLabel(f)).toBe('C maj → F maj')
    expect(smoothMatches(held(60, 65, 69), f, SETTINGS)).toBe(true)
    expect(smoothMatches(held(41, 60, 65, 69), f, SETTINGS)).toBe(true)
    expect(
      smoothMatches(held(41, 60, 65, 69), f, {
        ...SETTINGS,
        allowOctaveDoubling: false,
      }),
    ).toBe(false)
  })

  it('is neither another shape nor the same one an octave off', () => {
    expect(smoothMatches(held(65, 69, 72), asked(5), SETTINGS)).toBe(false)
    expect(smoothMatches(held(72, 77, 81), asked(5), SETTINGS)).toBe(false)
  })

  it('is either of two as near', () => {
    for (const notes of [
      [62, 66, 69],
      [57, 62, 66],
    ]) {
      expect(smoothMatches(held(...notes), asked(2), SETTINGS)).toBe(true)
    }
  })

  it('follows Strict extra notes', () => {
    const keys = held(60, 65, 66, 69)
    expect(smoothMatches(keys, asked(5), SETTINGS)).toBe(false)
    expect(
      smoothMatches(keys, asked(5), { ...SETTINGS, strictExtraNotes: false }),
    ).toBe(true)
  })

  it('starts on any close shape anywhere', () => {
    const start = asked(5, null)
    for (const notes of [
      [53, 57, 60],
      [72, 77, 81],
    ]) {
      expect(smoothMatches(held(...notes), start, SETTINGS)).toBe(true)
    }
    expect(smoothMatches(held(53, 60, 69), start, SETTINGS)).toBe(false)
  })
})

describe('what a miss is told', () => {
  it('is that a nearer shape is there, when the chord was right', () => {
    const hint = smoothHint(1, held(65, 69, 72), asked(5), SETTINGS)
    expect(hint).toEqual({
      kind: 'farther',
      text: 'Right chord, but a nearer shape is there',
    })
    expect(smoothHint(2, held(53, 60, 69), asked(5), SETTINGS)).toEqual({
      kind: 'farther',
      text: 'Right chord, but keep its notes within an octave',
    })
  })

  it('is the ordinary mark for a wrong key, and the shape from the third', () => {
    expect(smoothHint(1, held(60, 65, 68), asked(5), SETTINGS)).toEqual({
      kind: 'wrong-keys',
      notes: [68],
    })
    expect(smoothHint(3, held(65, 69, 72), asked(5), SETTINGS)).toEqual({
      kind: 'reveal',
      notes: [60, 65, 69],
      farther: true,
    })
    expect(smoothHint(3, held(60, 65, 68), asked(5), SETTINGS)).toEqual({
      kind: 'reveal',
      notes: [60, 65, 69],
    })
  })
})

describe('keeping the chain under the hand', () => {
  it('never deals the notes already under it', () => {
    const pool = [combo(0, 'maj6'), combo(9, 'min7'), combo(5)]
    expect(smoothFollowers(pool, [combo(0, 'maj6')], FROM_C)).toEqual([
      combo(5),
    ])
  })

  it('turns back before it wanders too far, and never runs dry', () => {
    const random = seeded(7)
    // From the left hand's octave as well as the right's.
    for (const start of [C_ROOT, [40, 43, 48]]) {
      let chain = smoothChain(null, '0:maj', 'C maj', start)
      let at = combo(0)
      const { home } = chain
      for (let i = 0; i < 500; i++) {
        const next = smoothFollowers(MAJORS, [at], chain)
        // Read as the dealer does: from the shape before the current chord.
        at = next[Math.floor(random() * next.length)] as ChordCombo
        const { example } = smoothly(createPrompt(at), chain)
        chain = smoothChain(chain, '', '', example)
        const middle = example.reduce((a, b) => a + b) / example.length
        expect(Math.abs(middle - home)).toBeLessThanOrEqual(SMOOTH_WANDER)
      }
      expect(chain.home).toBe(home)
    }
  })

  // The longest any chord goes without a change to it, and how far the hand gets,
  // over a session played as the store plays it.
  const session = (
    pool: readonly ChordCombo[],
    seed: number,
    take: 'low' | 'high' | 'either',
  ) => {
    const random = seeded(seed)
    const dealer = new Dealer({
      stats: NO_HISTORY,
      holdNewUnlocks: () => false,
      rng: random,
    })
    const reached: string[] = []
    const last = new Map(pool.map((c) => [comboKey(c), 0]))
    let chain: SmoothChain | null = null
    let gap = 0
    let off = 0
    for (let i = 1; i <= 150; i++) {
      const { combo: at } = dealer.deal(
        [pool],
        false,
        (c) => c,
        (from, ahead) => smoothFollowers(from, ahead, chain, reached),
      )
      const prompt = smoothly(createPrompt(at as ChordCombo), chain)
      const shapes = [...prompt.smooth.shapes].sort((a, b) => a[0]! - b[0]!)
      const high = take === 'either' ? random() < 0.5 : take === 'high'
      const shape = shapes.at(high ? -1 : 0) ?? prompt.example
      chain = smoothChain(chain, comboKey(at), '', shape, prompt.smooth.shapes)
      const middle = shape.reduce((a, b) => a + b) / shape.length
      off = Math.max(off, Math.abs(middle - chain.home))
      if (prompt.smooth.from !== null) {
        reached.push(comboKey(at))
        last.set(comboKey(at), i)
      }
      gap = Math.max(gap, ...[...last.values()].map((when) => i - when))
    }
    return { gap, off }
  }

  it.each<[string, ChordCombo[]]>([
    ['C D E', [combo(0), combo(2), combo(4)]],
    ['C F G', [combo(0), combo(5), combo(7)]],
    [
      'D min7 G7 C maj7',
      [combo(2, 'min7'), combo(7, 'dom7'), combo(0, 'maj7')],
    ],
    ['F F min G G min', [5, 7].flatMap((r) => [combo(r), combo(r, 'min')])],
    ['C D E F♯', [combo(0), combo(2), combo(4), combo(6)]],
    ['C D E F G', [combo(0), combo(2), combo(4), combo(5), combo(7)]],
    [
      'eight major and minor',
      [0, 1, 2, 3].flatMap((r) => [combo(r), combo(r, 'min')]),
    ],
  ])('keeps every chord coming, and the hand in place: %s', (_, pool) => {
    for (let seed = 1; seed <= 10; seed++) {
      for (const take of ['low', 'high', 'either'] as const) {
        const { gap, off } = session(pool, seed, take)
        expect(off).toBeLessThanOrEqual(SMOOTH_WANDER)
        // The wait itself, the changes already in the queue, and another round
        // where the chord first started the chain again.
        expect(gap).toBeLessThanOrEqual(
          2 * SMOOTH_WAIT_ROUNDS * pool.length + 8,
        )
      }
    }
  })

  it('starts again on the shape nearest to where it began', () => {
    // The hand a fifth below: C and its two near shapes of D.
    const low = smoothChain(FROM_C, '0:maj', 'C maj', [55, 60, 64])
    const lower = { ...low, notes: [52, 55, 60] }
    const again = smoothly(createPrompt(combo(2)), lower)
    expect(startsAgain(again.smooth)).toBe(true)
    expect(again.smooth).toEqual({
      from: null,
      shapes: [[62, 66, 69]],
      home: FROM_C.home,
    })
    expect(again.example).toEqual([62, 66, 69])
    expect(smoothMatches(held(62, 66, 69), again, SETTINGS)).toBe(true)
    expect(smoothMatches(held(50, 54, 57), again, SETTINGS)).toBe(false)
    expect(smoothHint(1, held(50, 54, 57), again, SETTINGS)).toEqual({
      kind: 'farther',
      text: 'Right chord, but play it where it is shown',
    })
  })

  it('deals on when every chord leads away', () => {
    const pool = [combo(0), combo(1)]
    expect(smoothFollowers(pool, [combo(0)], FROM_C)).toEqual([combo(1)])
    expect(smoothFollowers([combo(0)], [combo(0)], FROM_C)).toEqual([combo(0)])
  })
})

// The course's drills round the circle of fifths, against the rule. Their two
// shapes take turns, so only every other change is to the nearest shape; the
// one between is to the next nearest. No finger ever goes farther than a major
// third.
describe("Course's circle drills", () => {
  const inversionOf = (shape: keyof typeof SHAPE_VOICINGS) =>
    ['root-position', 'first-inversion', 'second-inversion'].indexOf(
      SHAPE_VOICINGS[shape],
    )

  it.each([...FAMILY_DRILLS, ...SEVEN_MAJORS_DRILLS, ...ALL_TWELVE_DRILLS])(
    '%#: takes the nearest and the next nearest in turn',
    ({ chords, shapes }) => {
      const [first, ...rest] = chords.map(({ chord }) => chord)
      let hand = rankShapes(C_ROOT, first!).find(
        (s) => s.inversion === inversionOf(shapes[0]),
      )!
      const ranks = rest.map((chord, i) => {
        const ranked = rankShapes(hand.notes, chord)
        const rank = ranked.findIndex(
          (s) => s.inversion === inversionOf(shapes[(i + 1) % 2]!),
        )
        const next = ranked[rank]!
        next.notes.forEach((note, voice) => {
          expect(Math.abs(note - hand.notes[voice]!)).toBeLessThanOrEqual(4)
        })
        hand = next
        return rank
      })
      const turns = ranks.map((_, i) => (ranks[0]! + i) % 2)
      expect(ranks).toEqual(turns)
    },
  )

  it('climbs a fifth in one round when every change is the nearest', () => {
    const [drill] = FAMILY_DRILLS
    const [, ...rest] = drill!.chords
    const end = rest.reduce<readonly number[]>(
      (hand, { chord }) => nearestShapes(hand, chord)[0]!.notes,
      C_ROOT,
    )
    expect(end).toEqual([67, 72, 76])
  })
})
