import { describe, expect, it } from 'vitest'
import { AppStorage } from './appStorage'
import { migrateState } from './migrate'
import { PersistedWrongNotes, sanitizeWrongNotes } from './wrongNotes'
import { defaultState } from './schema'

const count = { times: 3, since: 1 }

describe('saved wrong notes', () => {
  it('read as none in a save made before them', () => {
    const { wrongNotes: _none, ...older } = defaultState()
    const state = migrateState({
      ...older,
      comboStats: {
        '0:maj:any': {
          attempts: 1,
          firstTrySuccesses: 0,
          recentOutcomes: ['missed'],
          timeToCorrectMs: [900],
        },
      },
    })
    expect(state.wrongNotes).toEqual({})
    expect(Object.keys(state.comboStats)).toEqual(['0:maj:any'])
  })

  it('come back as they were saved', () => {
    const wrongNotes = {
      '0:maj': { '4>3': count },
      '0:maj7': { '4>3,11>10': count },
      's:9:harmonic-minor': { '11>10': count },
    }
    const saved: unknown = JSON.parse(
      JSON.stringify({ ...defaultState(), wrongNotes }),
    )
    expect(migrateState(saved).wrongNotes).toEqual(wrongNotes)
  })

  it('lose only what is garbled', () => {
    expect(
      sanitizeWrongNotes({
        '0:maj': {
          '4>3': count,
          '4>4': count,
          '4>9': count,
          '3>4': count,
          '7>6': { times: 0, since: 0 },
          '7>8': { times: 2, since: 9 },
          '0>1': 'x',
          '7>6,4>3': count,
          '4>3,4>5': count,
          '4>3,': count,
        },
        '0:gone': { '4>3': count },
        '12:maj': { '4>3': count },
        's:0:major': [],
      }),
    ).toEqual({ '0:maj': { '4>3': count } })
    expect(sanitizeWrongNotes(undefined)).toEqual({})
    expect(sanitizeWrongNotes([])).toEqual({})
  })
})

describe('PersistedWrongNotes', () => {
  it('writes through to the saved state', () => {
    let text: string | null = null
    const storage = new AppStorage({
      get: () => text,
      set(_key, value) {
        text = value
        return true
      },
    })
    new PersistedWrongNotes(storage).save({ '0:maj': { '4>3': count } })
    expect(text).toContain('"4>3"')
    expect(new PersistedWrongNotes(storage).all()).toEqual({
      '0:maj': { '4>3': count },
    })
  })
})
