import { describe, expect, it } from 'vitest'
import {
  ALL_PITCH_CLASSES,
  BUILT_IN_VOICING_LIBRARY,
  voicingLibrary,
  type ChordTypeId,
} from '../theory'
import type { ChordCombo } from './combos'
import { byEar } from './ear'
import {
  asDealt,
  heardInSession,
  heardLately,
  mixUpOf,
  soundLabel,
  soundsOnOneBass,
  topMixUps,
  type EarSoundKind,
  type MixUp,
} from './earSounds'
import { createPrompt } from './prompts'
import type { SessionEvent } from './session'
import { allComboRows, applyOutcome, type ComboStatRecord } from './stats'

const chord = (
  root: number,
  typeId: ChordTypeId,
  voicingId = 'any',
): ChordCombo => ({ root, typeId, voicingId, ear: true })
const kind = (typeId: ChordTypeId, inversion = 0): EarSoundKind => ({
  typeId,
  inversion,
})
const samples = (combos: readonly ChordCombo[]) =>
  soundsOnOneBass(combos, BUILT_IN_VOICING_LIBRARY)

describe('soundsOnOneBass (§7.3)', () => {
  it('gives each chord type once, on the bass most of them share', () => {
    const result = samples([
      chord(0, 'maj7'),
      chord(0, 'dom7'),
      chord(2, 'dom7'),
      chord(2, 'min7'),
      chord(2, 'maj7'),
    ])
    expect(result.map(({ combo }) => combo)).toEqual([
      chord(2, 'maj7'),
      chord(2, 'min7'),
      chord(2, 'dom7'),
    ])
  })

  it('moves a type never dealt on that bass onto it', () => {
    const result = samples([
      chord(5, 'dim'),
      chord(5, 'maj'),
      chord(3, 'min'),
      chord(3, 'maj'),
    ])
    expect(result.map(({ combo }) => combo)).toEqual([
      chord(3, 'maj'),
      chord(3, 'min'),
      chord(3, 'dim'),
    ])
  })

  it('plays inversions as sounds of their own, on one bass too', () => {
    const drills = ALL_PITCH_CLASSES.flatMap((root) =>
      (['maj', 'min'] as const).flatMap((typeId) =>
        ['first-inversion', 'second-inversion'].map((voicingId) =>
          chord(root, typeId, voicingId),
        ),
      ),
    )
    const result = samples(drills)
    expect(result.map((sample) => soundLabel(sample.kind))).toEqual([
      'maj 1st inversion',
      'maj 2nd inversion',
      'min 1st inversion',
      'min 2nd inversion',
    ])
    const basses = result.map(({ combo }) => {
      const { example } = byEar(createPrompt(combo))
      return Math.min(...example)
    })
    expect(new Set(basses)).toEqual(new Set([48]))
  })

  it('counts one type in several spreads once', () => {
    expect(
      samples([
        chord(0, 'maj', 'closed'),
        chord(0, 'maj', 'open'),
        chord(0, 'min', 'open'),
      ]),
    ).toHaveLength(2)
    expect(samples([])).toEqual([])
  })
})

describe('mixUpOf (§6.7)', () => {
  const hidden = byEar(createPrompt(chord(0, 'min7')))
  const played = (...notes: number[]) => mixUpOf(new Set(notes), hidden)

  it('reads the chord played instead, inversion and all', () => {
    expect(played(48, 52, 55, 58)).toEqual({
      hidden: kind('min7'),
      played: kind('dom7'),
    })
    expect(played(48, 53, 57)?.played).toEqual(kind('maj', 2))
  })

  it('says nothing for no chord, or one on another bass', () => {
    expect(played(48, 49, 50, 51)).toBeNull()
    expect(played(52, 55, 58, 60)).toBeNull()
  })

  it('or for the right notes voiced wrong', () => {
    const closed = byEar(createPrompt(chord(0, 'maj', 'closed')))
    expect(mixUpOf(new Set([48, 55, 64]), closed)).toBeNull()
  })

  it('or for a pattern’s own notes, though they spell another chord', () => {
    const voicings = voicingLibrary([
      {
        kind: 'pattern',
        id: 'no-third',
        name: 'No third',
        leftHand: [1, 5],
        rightHand: [1, 2, 5],
      },
    ])
    const hidden = byEar(
      createPrompt(chord(0, 'maj', 'no-third'), undefined, voicings),
    )
    expect(mixUpOf(new Set([48, 50, 55, 60, 62]), hidden)).toBeNull()
    expect(mixUpOf(new Set([48, 51, 55, 60, 63]), hidden)).toEqual({
      hidden: kind('maj'),
      played: kind('min'),
    })
  })
})

describe('asDealt (§6.7)', () => {
  // C E G A is C maj6, and A min7 over its third.
  const mixUp: MixUp = { hidden: kind('dom7'), played: kind('maj6') }
  const named = (...combos: ChordCombo[]) =>
    asDealt(mixUp, combos, BUILT_IN_VOICING_LIBRARY).played

  it('calls the chord played by the name the session has for it', () => {
    expect(
      named(chord(0, 'dom7'), chord(9, 'min7', 'first-inversion')),
    ).toEqual(kind('min7', 1))
  })

  it('leaves a name the session uses, or a chord it never deals', () => {
    expect(
      named(chord(9, 'min7', 'first-inversion'), chord(0, 'maj6')),
    ).toEqual(kind('maj6'))
    expect(named(chord(0, 'dom7'), chord(0, 'min7'))).toEqual(kind('maj6'))
  })
})

describe('topMixUps (§7.4)', () => {
  const mix = (hidden: ChordTypeId, played: ChordTypeId): MixUp => ({
    hidden: kind(hidden),
    played: kind(played),
  })

  it('counts a pair both ways round', () => {
    const log = [mix('dom7', 'min7'), mix('min7', 'dom7'), mix('dom7', 'min7')]
    expect(topMixUps(log)).toEqual([
      { a: kind('min7'), b: kind('dom7'), count: 3 },
    ])
  })

  it('names the top 3, a tie going to the more recent', () => {
    const log = [
      mix('maj7', 'min7'),
      mix('min7', 'dom7'),
      mix('maj7', 'dom7'),
      mix('dom7', 'min7'),
      mix('dim7', 'dom7'),
    ]
    expect(
      topMixUps(log).map(({ a, b, count }) => [a.typeId, b.typeId, count]),
    ).toEqual([
      ['min7', 'dom7', 2],
      ['dom7', 'dim7', 1],
      ['maj7', 'dom7', 1],
    ])
    expect(topMixUps([])).toEqual([])
  })

  it('keeps the inversions of one type apart', () => {
    expect(
      topMixUps([{ hidden: kind('maj', 1), played: kind('maj', 2) }]),
    ).toEqual([{ a: kind('maj', 1), b: kind('maj', 2), count: 1 }])
  })
})

describe('heard first try', () => {
  it('adds a session up by chord type, across bass notes', () => {
    const event = (key: string, firstTry: boolean): SessionEvent => ({
      key,
      label: key,
      outcome: firstTry ? 'first-try' : 'missed',
      timeToCorrectMs: 1_000,
    })
    const events = [
      event('e:0:min7:any', true),
      event('e:2:min7:any', false),
      event('e:0:maj7:any', true),
      event('e:0:maj:first-inversion', true),
      event('0:dom7:any', true), // by name
    ]
    expect(heardInSession(events, BUILT_IN_VOICING_LIBRARY)).toEqual([
      { kind: kind('maj', 1), firstTry: 1, total: 1 },
      { kind: kind('maj7'), firstTry: 1, total: 1 },
      { kind: kind('min7'), firstTry: 1, total: 2 },
    ])
  })

  it('reads the recent reps by ear alone from the saved records', () => {
    const record = (misses: number, hits: number) => {
      let result: ComboStatRecord | null = null
      for (let i = 0; i < misses; i++) {
        result = applyOutcome(result, 'missed', 2_000, 2)
      }
      for (let i = 0; i < hits; i++) {
        result = applyOutcome(result, 'first-try', 2_000, 2)
      }
      return result!
    }
    const rows = allComboRows({
      'e:0:min7:any': record(5, 10), // the misses have left the window
      'e:1:min7:any': record(5, 5),
      'e:0:dom7:any': record(1, 0),
      'e:0:gone:any': record(1, 0),
      '0:dom7:any': record(0, 9),
      's:0:major:up-1': record(0, 9),
    })
    expect(heardLately(rows, BUILT_IN_VOICING_LIBRARY)).toEqual([
      { kind: kind('min7'), firstTry: 15, total: 20 },
      { kind: kind('dom7'), firstTry: 0, total: 1 },
    ])
  })
})
