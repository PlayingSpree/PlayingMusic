import { expect, it } from 'vitest'
import { barsNamed } from './barWords'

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
