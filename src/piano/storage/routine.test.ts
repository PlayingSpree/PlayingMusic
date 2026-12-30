import { describe, expect, it } from 'vitest'
import { EMPTY_ROUTINE } from '../practice/routine'
import { fakeBrowser } from '../../shared/testing'
import { AppStorage } from './appStorage'
import { PersistedRoutine, sanitizeRoutine } from './routine'

describe('the saved routine', () => {
  it('reads junk as nothing picked', () => {
    for (const junk of [undefined, null, 7, 'x', [], {}]) {
      expect(sanitizeRoutine(junk)).toEqual(EMPTY_ROUTINE)
    }
    expect(
      sanitizeRoutine({
        goal: { kind: 'piece', id: 5 },
        lastEasy: 'dancing',
        folded: 'yes',
      }),
    ).toEqual(EMPTY_ROUTINE)
  })

  it('is there after a reload, and a goal opens the card again', () => {
    const browser = fakeBrowser()
    const open = () => new PersistedRoutine(new AppStorage(browser.open()))
    const saved = open()
    saved.fold(true)
    expect(open().record.folded).toBe(true)
    saved.setGoal({ kind: 'piece', id: 'a' })
    saved.tookTurn('reading')
    expect(open().record).toEqual({
      goal: { kind: 'piece', id: 'a' },
      lastEasy: 'reading',
      folded: false,
    })
  })
})
