import { describe, expect, it } from 'vitest'
import { fakeBrowser } from '../../shared/testing'
import { AppStorage } from './appStorage'
import { PersistedTheory, sanitizeTheory } from './theory'

describe('Theory’s record', () => {
  it('keeps what it knows and drops the rest', () => {
    const recent = Array<boolean>(12).fill(true)
    expect(
      sanitizeTheory({
        keys: {
          'major:0': { recent, passed: true },
          'major:1': { recent: [true, 'yes'], passed: true },
          'major:2': 'junk',
          'major:99': { recent: [], passed: false },
          'minor:0': { recent: [] },
        },
        tubas: { 'major:0': { recent: [], passed: true } },
      }),
    ).toEqual({
      keys: {
        'major:0': { recent: recent.slice(2), passed: true },
        'minor:0': { recent: [], passed: false },
      },
    })
    expect(sanitizeTheory(undefined)).toEqual({})
  })

  it('is saved answer by answer, and reset by topic', () => {
    const browser = fakeBrowser()
    const saved = new PersistedTheory(new AppStorage(browser.open()))
    saved.show('keys', 'major:0')
    for (let i = 0; i < 3; i++) saved.answer('keys', 'major:0', true)
    // Showing one again takes nothing back.
    saved.show('keys', 'major:0')
    const again = new PersistedTheory(new AppStorage(browser.open()))
    expect(again.record).toEqual({
      keys: { 'major:0': { recent: [true, true, true], passed: true } },
    })
    again.reset('keys')
    expect(saved.record).toEqual({})
  })
})
