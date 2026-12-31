import { expect, it } from 'vitest'
import { barNumbers, barsNamed } from './barWords'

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
