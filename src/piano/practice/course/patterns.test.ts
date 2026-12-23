import { describe, expect, it } from 'vitest'
import {
  RHYTHMS,
  type PatternNote,
  type Play,
  type Rhythm,
  type RhythmId,
} from './patterns'
import { countsPerBeat, TARGET_TEMPO } from './tempos'

const IDS = Object.keys(RHYTHMS) as RhythmId[]
const ALL = IDS.map((id) => [id, RHYTHMS[id] as Rhythm] as const)

// Back into the words the pages were read down in: R the right hand's chord,
// Low its lowest note, Up the rest; Root and the others single notes, with their
// octave when it isn't the bass's own.
const TONES = {
  root: 'Root',
  second: 'Second',
  third: 'Third',
  fourth: 'Fourth',
  fifth: 'Fifth',
  sixth: 'Sixth',
  flatSeventh: 'Flat7',
}
const SHAPES = { chord: 'R', lowest: 'Low', upper: 'Up' }

function said(play: Play): string {
  if (typeof play === 'string') return SHAPES[play]
  return play
    .map(({ tone, octave }) => `${TONES[tone]}${octave === 0 ? '' : octave}`)
    .join('+')
}

function countOf(at: number, counts: number): string {
  const bar = Math.floor(at / counts)
  const within = at - bar * counts
  const after = { 0: '', 0.25: 'a', 0.5: '&', 0.75: '&a' }[within % 1] ?? '?'
  return `${bar > 0 ? `${bar + 1}:` : ''}${Math.floor(within) + 1}${after}`
}

function written(rhythm: Rhythm, hand: PatternNote['hand']): string {
  return rhythm.notes
    .filter((note) => note.hand === hand)
    .map((note) => {
      const or = note.or ? `/${SHAPES[note.or]}` : ''
      const maybe = note.optional ? '?' : ''
      return `${countOf(note.at, rhythm.meter.counts)} ${said(note.play)}${or}${maybe}`
    })
    .join(', ')
}

// Every pattern as the pages have it, right hand then left, bar 2 as 2:.
const PAGES: Record<RhythmId, readonly [right: string, left: string]> = {
  'left-note-right-chord': ['2 R, 4 R', '1 Root, 3 Root'],
  'straight-beat': ['1 R, 2 R, 3 R, 4 R', '1 Root'],
  'straight-beat-held': ['1 R, 3 R', '1 Root, 3 Root'],
  'straight-beat-eighths': [
    '1 R, 1& R, 2 R, 2& R, 3 R, 3& R, 4 R, 4& R',
    '1 Root',
  ],
  'half-beat-bounce': [
    '1 R, 2 R, 3 R, 4 R',
    '1 Root, 2& Root, 3 Root, 4& Root',
  ],
  'oom-pah': ['1 R, 2 R, 3 R, 4 R', '1 Root, 3 Fifth-1'],
  'oom-pah-2': ['2 R, 4 R', '1 Root, 3 Fifth-1'],
  'oom-pah-pah': ['2 R, 3 R, 2:2 R, 2:3 R', '1 Root, 2:1 Fifth-1'],
  'six-eight-split': ['3 Low, 4 Up, 5 Low', '1 Root, 2 Fifth, 6 Fifth'],
  'six-eight-split-light': [
    '4 Third1',
    '1 Root, 2 Fifth, 3 Root1, 5 Root1, 6 Fifth',
  ],
  'split-chord': [
    '1 R, 1& Low, 2 Up, 2& Low, 3 Up, 3& Low, 4 Up, 4& Low',
    '1 Root',
  ],
  'left-note-split-chord': [
    '1& Low, 2 Up, 2& Low, 3& Low, 4 Up, 4& Low',
    '1 Root, 3 Root',
  ],
  'left-note-split-chord-slow': ['2 Low, 3 Up, 4 Low', '1 Root'],
  'country-shuffle': [
    '3 Low, 4 Up, 6 Low, 9 Low, 10 Up, 12 Low',
    '1 Root, 7 Fifth-1',
  ],
  'country-straight': [
    '1& Low, 2 Up, 2& Low, 3& Low, 4 Up, 4& Low',
    '1 Root, 3 Fifth-1',
  ],
  'country-three-four': ['2 Low, 3 Up, 2:2 Low, 2:3 Up', '1 Root, 2:1 Fifth-1'],
  twist: [
    '1 R, 1& R, 2 R, 2& R, 3 R, 3& R, 4 R, 4& R',
    '1 Root, 2& Third, 4 Fifth',
  ],
  'static-broken-chord': ['1 R', '1 Root'],
  'static-broken-chord-1-5-1': ['1 R', '1 Root, 1& Fifth, 2 Root1'],
  'three-beat-bounce': ['1 R, 2 R, 3 R', '1 Root, 2& Root, 3& Root'],
  'three-beat-bounce-light': ['1 R, 2 Low, 3 Low', '1 Root, 2& Root, 3& Root'],
  'three-beat-bounce-slow': ['1 R, 2 R, 3 R', '1 Root, 3& Root'],
  'bossa-nova-bounce': ['1 R, 2& R, 4 R', '1 Root, 3& Root, 4& Root'],
  'twist-2': ['1& R, 3& R, 4& R/Low', '1 Root, 2& Third, 4 Fifth'],
  reggae: ['1& R, 2& R, 3& R, 4& R', '1 Root, 2a Root, 3 Root, 4a Root'],
  'reggae-half': ['2 R, 4 R', '1 Root, 3& Root'],
  'reggae-double': [
    '1& R, 1&a R, 2& R, 2&a R, 3& R, 3&a R, 4& R, 4&a R',
    '1a Root, 2a Root, 3a Root, 4a Root',
  ],
  'reggae-double-half': ['2 R, 2& R, 4 R, 4& R', '1& Root, 3& Root'],
  'more-six-eight': [
    '1 R, 2 Low, 4 R, 5 Low',
    '1 Root, 3 Root, 4 Root?, 6 Root',
  ],
  'more-six-eight-2': [
    '1 R, 2 Low, 3 Low, 4 R, 5 Low',
    '1 Root, 2& Root, 6 Root',
  ],
  'more-six-eight-3': [
    '1 R, 2 Low, 3 Low, 4 R, 5 Low, 6 Low',
    '1 Root, 2& Root, 5& Root',
  ],
  'more-six-eight-4': [
    '1 R, 2 Low, 3 Low, 4 R, 5 Low, 6 Low',
    '1 Root, 2& Root, 3& Root, 4 Root, 5& Root, 6& Root',
  ],
  'more-six-eight-5': ['1 R, 4 R, 6 Low', '1 Root, 5 Root'],
  'broken-chord-ballad': [
    '1& Root1, 2 Third1, 2& Fifth1, 4& Root3, 5 Third3, 5& Fifth3',
    '1 Root, 3 Root2, 3& Third2, 4 Fifth2',
  ],
  '1-5-123': [
    '2& Second1, 3 Third1, 3& Second1',
    '1 Root, 1& Fifth, 2 Root1, 4 Root1, 4& Fifth',
  ],
  '1-5-123-5-1': [
    '4 Second1, 5 Third1, 6 Fifth1, 7 Root2, 8 Fifth1, 9 Third1',
    '1 Root, 2 Fifth, 3 Root1, 10 Second1, 11 Root1, 12 Fifth',
  ],
  '1-5-1-3-5': [
    '2& Third1, 3 Fifth1, 3& Third1',
    '1 Root, 1& Fifth, 2 Root1, 4 Root1, 4& Fifth',
  ],
  'broken-chord-two-octaves': [
    '4 Root1, 5 Third1, 6 Fifth1',
    '1 Root, 2 Third, 3 Fifth',
  ],
  'broken-chord-four-octaves': [
    '4 Root1, 5 Third1, 6 Fifth1, 2:4 Root3, 2:5 Third3, 2:6 Fifth3',
    '1 Root, 2 Third, 3 Fifth, 2:1 Root2, 2:2 Third2, 2:3 Fifth2',
  ],
  '1-5-123-six-eight': ['4 Second1, 5 Third1', '1 Root, 2 Fifth, 3 Root1'],
  'left-hand-split': ['', '1 Root, 2 Third+Fifth, 3 Third+Fifth'],
  'left-hand-1-5-123': ['', '1 Root, 1& Fifth, 2 Root1, 2& Second1, 3 Third1'],
  'left-hand-split-held': ['', '1 Root, 2 Third+Fifth'],
  'improvising-1-5-123': [
    '2& Second1, 3 Third1',
    '1 Root, 1& Fifth, 2 Root1, 2:1 Root?, 2:1& Fifth?',
  ],
  '1-5-123-three-four': ['2& Second1, 3 Third1', '1 Root, 1& Fifth, 2 Root1'],
  'triad-blues': ['1 R', '1 Root, 2 Third, 3 Fifth, 4 Third'],
  'triad-blues-alternate': [
    '1& R, 2& R, 3& R, 4& R',
    '1 Root, 2 Third, 3 Fifth, 4 Third',
  ],
  'straight-eight-boogie': [
    '1& R, 2& R, 3& R, 4& R',
    '1 Root, 2 Third, 3 Fifth, 4 Sixth',
  ],
  'straight-eight-boogie-eighths': [
    '1 R, 1& R, 2 R, 2& R, 3 R, 3& R, 4 R, 4& R',
    '1 Root, 2 Third, 3 Fifth, 4 Sixth',
  ],
  'extended-boogie': [
    '1& R, 2& R, 3& R, 4& R, 2:1& R, 2:2& R, 2:3& R, 2:4& R',
    '1 Root, 2 Third, 3 Fifth, 4 Sixth, ' +
      '2:1 Flat7, 2:2 Sixth, 2:3 Fifth, 2:4 Third',
  ],
  'extended-boogie-eighths': [
    '1 R, 1& R, 2 R, 2& R, 3 R, 3& R, 4 R, 4& R, ' +
      '2:1 R, 2:1& R, 2:2 R, 2:2& R, 2:3 R, 2:3& R, 2:4 R, 2:4& R',
    '1 Root, 2 Third, 3 Fifth, 4 Sixth, ' +
      '2:1 Flat7, 2:2 Sixth, 2:3 Fifth, 2:4 Third',
  ],
  'blueberry-hill': [
    '1 R, 2 R, 3 R, 4 R, 5 R, 6 R, 7 R, 8 R, 9 R, 10 R, 11 R, 12 R',
    '1 Root, 6 Third, 7 Fifth, 10 Third, 12 Fifth',
  ],
  'boogie-shuffle': [
    '1 R',
    '1 Root+Fifth, 3 Root+Fifth, 4 Root+Sixth, 6 Root+Sixth, ' +
      '7 Root+Fifth, 9 Root+Fifth, 10 Root+Sixth, 12 Root+Sixth',
  ],
  'blues-brothers': [
    '1 Root1+Third1+Fifth1, 2 Root1+Third1+Fifth1, ' +
      '3 Root1+Fourth1+Sixth1, 4 Root1+Fourth1+Sixth1, ' +
      '2:1 Root1+Fifth1+Flat71, 2:2 Root1+Fifth1+Flat71, ' +
      '2:3 Root1+Fourth1+Sixth1, 2:4 Root1+Fourth1+Sixth1',
    '2& Root, 4& Root, 2:2& Root, 2:4& Root',
  ],
}

describe('the rhythm patterns', () => {
  it.each(ALL)('%s lands on the counts its page has', (id, rhythm) => {
    expect([written(rhythm, 'rh'), written(rhythm, 'lh')]).toEqual(PAGES[id])
  })

  it.each(ALL)('%s fits its meter', (id, { meter, bars, notes, free }) => {
    for (const { at } of notes) {
      expect(at).toBeGreaterThanOrEqual(0)
      expect(at).toBeLessThan(bars * meter.counts)
      expect((at * 4) % 1).toBe(0)
    }
    if (free) expect(free.from).toBeLessThan(bars * meter.counts)
    // Every bar has something on it, or the pattern is shorter than it says.
    const played = new Set(notes.map(({ at }) => Math.floor(at / meter.counts)))
    expect(played.size).toBe(bars)
    // One hand can't start two things at once.
    const starts = notes.map(({ hand, at }) => `${hand} ${at}`)
    expect(new Set(starts).size).toBe(starts.length)
    expect(TARGET_TEMPO[id]).toBeGreaterThanOrEqual(45)
    expect(meter.counts % countsPerBeat(meter)).toBe(0)
  })

  it('names tones from the bottom up where they are played together', () => {
    const height = ['root', 'second', 'third', 'fourth', 'fifth', 'sixth']
    for (const [, { notes }] of ALL) {
      for (const { play } of notes) {
        if (typeof play === 'string') continue
        const at = play.map(({ tone, octave }) => {
          const place = height.indexOf(tone)
          return octave * 7 + (place < 0 ? height.length : place)
        })
        expect(at).toEqual([...at].sort((a, b) => a - b))
      }
    }
  })

  it('takes the 5/4, the two-note left hand and the written shapes', () => {
    expect(RHYTHMS['broken-chord-ballad'].meter).toEqual({ counts: 5, unit: 4 })
    const shuffle: Rhythm = RHYTHMS['boogie-shuffle']
    expect(
      shuffle.notes
        .filter((n) => n.hand === 'lh')
        .every((n) => n.play.length === 2),
    ).toBe(true)
    const brothers: Rhythm = RHYTHMS['blues-brothers']
    expect(
      brothers.notes
        .filter((n) => n.hand === 'rh')
        .every((n) => n.asWritten === true),
    ).toBe(true)
  })
})
