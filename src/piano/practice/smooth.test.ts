import { describe, expect, it } from 'vitest'
import { nearestShapes, rankShapes, type ChordTypeId } from '../theory'
import type { ChordCombo, Combo } from './combos'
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
  SMOOTH_WANDER,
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
        // One change past the edge at most: the next brings it back.
        expect(Math.abs(middle - home)).toBeLessThan(SMOOTH_WANDER + 6)
      }
      expect(chain.home).toBe(home)
    }
  })

  it('stays there whichever of two near shapes the player takes', () => {
    const pools = [
      MAJORS,
      [combo(0), combo(5), combo(7)],
      [combo(0), combo(2), combo(4)],
      [combo(0), combo(2, 'min'), combo(4, 'min'), combo(5)],
    ]
    for (const pool of pools) {
      for (const end of [0, -1]) {
        const dealer = new Dealer({
          stats: NO_HISTORY,
          holdNewUnlocks: () => false,
          rng: seeded(11),
        })
        let chain: SmoothChain | null = null
        for (let i = 0; i < 200; i++) {
          const { combo: at } = dealer.deal(
            [pool],
            false,
            (c) => c,
            (from, ahead) => smoothFollowers(from, ahead, chain),
          )
          const prompt = smoothly(createPrompt(at as ChordCombo), chain)
          // Always the lower of the two, or always the higher.
          const shape: readonly number[] =
            [...prompt.smooth.shapes].sort((a, b) => a[0]! - b[0]!).at(end) ??
            prompt.example
          chain = smoothChain(chain, '', '', shape)
          const middle = shape.reduce((a, b) => a + b) / shape.length
          expect(Math.abs(middle - chain.home)).toBeLessThan(SMOOTH_WANDER + 2)
        }
      }
    }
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
