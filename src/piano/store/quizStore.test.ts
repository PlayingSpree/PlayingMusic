import { describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from '../../shared/testing'
import { RUN_LENGTH } from '../practice/quiz'
import { AppStorage, PersistedTheory } from '../storage'
import { createQuizStore } from './quizStore'

function setup(random = () => 0) {
  const browser = fakeBrowser()
  const storage = new AppStorage(browser.open())
  const saved = new PersistedTheory(storage)
  const play = vi.fn()
  const active = vi.fn()
  const store = createQuizStore({
    saved,
    random,
    play,
    silence: () => {},
    prime: () => {},
    active,
  })
  storage.onAdopt(() => store.getState().adoptSaved())
  const state = () => store.getState()
  const session = () => {
    const current = state().session
    if (current === null) throw new Error('no session')
    return current
  }
  const seeNew = () => {
    const seen: string[] = []
    while (state().session?.phase === 'new') {
      seen.push(session().item.name)
      state().gotIt()
    }
    return seen
  }
  // Answers the question on screen, wrongly with a letter given.
  const answer = (label = session().item.answer) => {
    state().answer(label)
    state().next()
  }
  return { browser, saved, play, active, state, session, seeNew, answer }
}

describe('a run', () => {
  it('shows the first three answers, then asks', () => {
    const { state, session, seeNew } = setup()
    state().start('keys')
    expect(seeNew()).toEqual(['C major', 'G major', 'F major'])
    expect(session()).toMatchObject({ phase: 'asking', done: 0, tapped: null })
    // Not the one looked at last, whose answer was just on screen.
    expect(session().item.name).not.toBe('F major')
  })

  it('plays the home chord, and waits only on a miss', () => {
    const { state, session, seeNew, play } = setup()
    state().start('keys')
    seeNew()
    state().answer('F')
    expect(session().phase).toBe('wrong')
    expect(play).toHaveBeenCalledOnce()
    expect(play.mock.calls[0]?.[0]).toHaveLength(3)
    // A second tap on the pad says nothing more.
    state().answer('C')
    expect(session().done).toBe(1)
    state().next()
    state().answer(session().item.answer)
    expect(session().phase).toBe('right')
  })

  it('opens the next answer in the middle of it, shown before it is asked', () => {
    const { state, session, seeNew, answer } = setup()
    state().start('keys')
    seeNew()
    for (let i = 0; session().phase === 'asking' && i < RUN_LENGTH; i++) {
      answer()
    }
    expect(session().phase).toBe('new')
    expect(session().item.name).toBe('D major')
    expect(session().done).toBeLessThan(RUN_LENGTH)
  })

  it('ends after twenty, with what it opened and what was mixed up', () => {
    const { state, session, seeNew, answer } = setup()
    state().start('keys')
    seeNew()
    const [first, second] = [session().item, 'G']
    answer(second)
    for (let i = 0; i < 100 && state().session !== null; i++) {
      if (session().phase === 'new') state().gotIt()
      else answer()
    }
    const { report } = state()
    expect(report).toMatchObject({ right: RUN_LENGTH - 1, total: RUN_LENGTH })
    expect(report?.opened.map(({ name }) => name)).toContain('D major')
    expect(report?.opened.map(({ name }) => name)).not.toContain('C major')
    expect(report?.mixUp).toMatchObject({ item: first, tapped: 'G', times: 1 })
  })

  it('keeps what was answered when it is quit, and goes on from it', () => {
    const { state, session, seeNew, answer } = setup()
    state().start('keys')
    state().end()
    expect(state().report).toBeNull()

    state().start('keys')
    seeNew()
    const { id } = session().item
    answer()
    state().end()
    expect(state().report).toMatchObject({ right: 1, total: 1, mixUp: null })
    expect(state().record.keys?.[id]?.recent).toEqual([true])

    state().start('keys')
    expect(state().report).toBeNull()
    // Shown once, and never again.
    expect(seeNew()).toEqual([])
  })

  it('counts each tap as activity, and no question that went on by itself', () => {
    const { state, session, seeNew, active } = setup()
    state().start('keys')
    seeNew()
    active.mockClear()
    state().answer(session().item.answer)
    state().next()
    expect(active).toHaveBeenCalledTimes(1)
  })
})

it('never asks the same twice running, with a new answer between them or not', () => {
  let seed = 7
  const { state, session } = setup(() => {
    seed = (seed * 16_807) % 2_147_483_647
    return seed / 2_147_483_647
  })
  const asked: string[] = []
  const twice: string[] = []
  for (let run = 0; run < 60; run++) {
    if (run % 8 === 0) state().reset('keys')
    asked.length = 0
    state().start('keys')
    while (state().session !== null) {
      if (session().phase === 'new') {
        state().gotIt()
        continue
      }
      const { item } = session()
      if (asked.at(-1) === item.id) twice.push(item.name)
      asked.push(item.id)
      state().answer(item.answer)
      state().next()
    }
  }
  expect(twice).toEqual([])
})

describe('a reset', () => {
  it('starts the topic over', () => {
    const { state, seeNew, answer } = setup()
    state().start('keys')
    seeNew()
    answer()
    state().end()
    state().reset('keys')
    expect(state().record).toEqual({})
  })

  it('in another window is taken over by a run', () => {
    const { browser, state, session, seeNew, answer } = setup()
    state().start('keys')
    seeNew()
    new PersistedTheory(new AppStorage(browser.open())).reset('keys')
    expect(state().record).toEqual({})
    // They have to be shown again, before one is asked.
    expect(session().phase).toBe('new')
    expect(seeNew()).toHaveLength(3)
    answer()
    expect(session().done).toBe(1)
  })
})
