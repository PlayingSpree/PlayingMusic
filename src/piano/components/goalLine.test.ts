import { describe, expect, it } from 'vitest'
import { goalLine } from './goalLine'

describe('goalLine', () => {
  it('keeps a streak only when there is one', () => {
    expect(goalLine(2.4, 10, 3)).toBe('8 more min today to keep the streak')
    expect(goalLine(2.4, 10, 0)).toBe('8 more min today to start a streak')
  })

  it('says when today is done', () => {
    expect(goalLine(10.2, 10, 1)).toBe('🔥 Streak safe — 10/10 min done today')
  })
})
