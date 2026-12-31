import { expect, it } from 'vitest'
import { fingerNotes } from '../practice/pieces'
import { written } from '../practice/pieces/testing'
import {
  barNumbers,
  barsNamed,
  fingersKept,
  noteNamed,
  ordinal,
} from './barWords'

const bars = [1, 2, 2, 3].map((number, at) => ({
  at,
  tempo: 0,
  fifths: 0,
  number,
}))

it('names the bars of a range by their printed numbers', () => {
  expect(barsNamed(bars, { from: 0, to: 0 })).toBe('bar 1')
  expect(barsNamed(bars, { from: 0, to: 3 })).toBe('bars 1–3')
})

it('names a bar split in two once', () => {
  expect(barsNamed(bars, { from: 1, to: 2 })).toBe('bar 2')
})

it('says in which beats a loop starts and ends', () => {
  const whole = { length: 1, meter: { beats: 4, unit: 4 } }
  const all = bars.map((bar) => ({ ...bar, ...whole }))
  const named = (from: number, to: number, start?: number, end?: number) =>
    barNumbers(all, { from, to, start, end })
  expect(named(0, 3, 0.75)).toBe('1 beat 4 – 3')
  expect(named(0, 3, 0.75, 0.75)).toBe('1 beat 4 – 3 beat 3')
  // Off the beat it is in the one before.
  expect(named(0, 3, 0.875, 0.625)).toBe('1 beat 4 – 3 beat 3')
  expect(named(0, 0, 0.25, 0.75)).toBe('1 beats 2–3')
  expect(named(0, 0, 0.75)).toBe('1 beat 4')
  // And of the whole bars alone.
  expect(named(0, 3)).toBe('1–3')
})

it('names a note by its bar, hand, place and spelling', () => {
  const flat = written({ at: 1.25, midi: 63, step: 30 })
  const low = written({ at: 1.5, midi: 48, step: 21, staff: 1 })
  // C flat, which is the B key of the octave below.
  const odd = written({ at: 1.5, midi: 71, step: 35 })
  const among = fingerNotes([
    ...[written({ at: 1, midi: 60, step: 28 }), flat, low, odd],
  ])
  expect(noteNamed(among, bars, flat, true)).toBe(
    'Bar 2, right hand · 2nd note · E♭',
  )
  expect(noteNamed(among, bars, low, true)).toBe(
    'Bar 2, left hand · 1st note · C',
  )
  expect(noteNamed(among, bars, odd, false)).toBe('Bar 2 · 3rd note · C♭')
})

it('counts in ordinals', () => {
  const all = [1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 112].map(ordinal)
  expect(all.join(' ')).toBe(
    '1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 101st 112th',
  )
})

it('says how many finger numbers a new file has kept', () => {
  expect(fingersKept({ kept: 40, of: 42 })).toBe(
    '40 of your 42 finger numbers kept. The other notes have changed.',
  )
  expect(fingersKept({ kept: 2, of: 3 })).toBe(
    '2 of your 3 finger numbers kept. The other note has changed.',
  )
  expect(fingersKept({ kept: 0, of: 3 })).toMatch(/^None of your 3/)
  expect(fingersKept({ kept: 0, of: 1 })).toMatch(/^Your finger number is gone/)
})
