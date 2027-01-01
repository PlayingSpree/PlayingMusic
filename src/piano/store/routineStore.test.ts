import { describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from '../../shared/testing'
import { EMPTY_COURSE, watch } from '../practice/course'
import type { RoutineGoal, Thing } from '../practice/routine'
import { AppStorage, PersistedRoutine } from '../storage'
import { createRoutineStore } from './routineStore'

const MIN = 60_000

// A session whose modes only say what is asked of them. `results` are the things
// that leave something to show when they end.
function setup({
  goal = { kind: 'piece', id: 'a' } as RoutineGoal,
  results = ['easy', 'course', 'piece'] as Thing['kind'][],
  gone = [] as Thing['kind'][],
} = {}) {
  const saved = new PersistedRoutine(new AppStorage(fakeBrowser().open()))
  saved.setGoal(goal)
  const calls: string[] = []
  let over = false
  const saveMinutes = vi.fn()
  const store = createRoutineStore({
    saved,
    facts: () => ({
      today: '2026-12-23',
      passed: { chords: 3, scales: 0 },
      readingLevel: 2,
      songStep: 0,
      course: watch(EMPTY_COURSE, 'straight-beat'),
      pieces: [{ id: 'a', name: 'Waltz', bars: 4 }],
    }),
    player: ({ kind }) => ({
      isThere: () => !gone.includes(kind),
      open: () => {
        over = false
        calls.push(`open ${kind}`)
      },
      finish: () => {
        calls.push(`finish ${kind}`)
        over = results.includes(kind)
        return over
      },
      isOver: () => over,
      close: () => {
        over = false
        calls.push(`close ${kind}`)
      },
    }),
    saveMinutes,
  })
  const state = () => store.getState()
  const at = () => {
    const { session } = state()
    if (session === null) return null
    const { things, index, phase, bare } = session
    return [things[index]?.kind, phase, ...(bare ? ['bare'] : [])]
  }
  return {
    ...{ saved, state, at, saveMinutes },
    overByItself: (value: boolean) => (over = value),
    hold: (...notes: number[]) => state().onHeldChange(new Set(notes)),
    // What was asked of the modes since the last look.
    asked: () => calls.splice(0),
  }
}

describe('a session of the routine', () => {
  it('needs a goal', () => {
    const { state, saved } = setup()
    saved.setGoal({ kind: 'piece', id: 'gone' })
    state().adoptSaved()
    expect(state().start('normal')).toBe(false)
    expect(state().session).toBeNull()
  })

  it('goes through its things, each with its result, by Next alone', () => {
    const { state, at, asked } = setup()
    state().start('normal')
    expect(at()).toEqual(['easy', 'playing'])
    state().next()
    expect(at()).toEqual(['easy', 'result'])
    expect(asked()).toEqual(['open easy', 'finish easy'])
    state().next()
    expect(at()).toEqual(['piece', 'playing'])
    expect(asked()).toEqual(['close easy', 'open piece'])
    state().next()
    state().next()
    expect(at()).toEqual(['pick', 'playing'])
    // Your pick has no result, so only the total.
    state().next()
    expect(at()).toEqual(['pick', 'finished', 'bare'])
    state().next()
    expect(at()).toBeNull()
  })

  it('shows the total over the last thing’s result, then goes Home', () => {
    const { state, at, asked, saveMinutes } = setup()
    state().start('short')
    state().next()
    expect(at()).toEqual(['piece', 'finished'])
    expect(saveMinutes).toHaveBeenCalled()
    asked()
    state().next()
    expect(at()).toBeNull()
    expect(asked()).toEqual(['close piece'])
  })

  it('goes straight on from a thing with nothing to show', () => {
    const { state, at } = setup({ results: ['piece'] })
    state().start('normal')
    state().next()
    expect(at()).toEqual(['piece', 'playing'])
  })

  it('goes on from a result the mode came to by itself', () => {
    const { state, at, overByItself, asked } = setup()
    state().start('normal')
    state().next()
    state().next()
    overByItself(true) // the bar map after a pass
    asked()
    state().next()
    expect(at()).toEqual(['pick', 'playing'])
    expect(asked()).toEqual(['close piece', 'open pick'])
  })

  it('plays on when the mode leaves its result by itself', () => {
    const { state, at, overByItself } = setup()
    state().start('short')
    state().next()
    overByItself(false) // a key on the bar map
    state().settle()
    expect(at()).toEqual(['piece', 'playing'])
  })

  it('counts active minutes, of the thing on, and ends nothing', () => {
    const { state, at } = setup()
    state().start('normal')
    state().played(6 * MIN)
    expect(at()).toEqual(['easy', 'playing'])
    state().next()
    state().played(MIN) // a chord on the Report is nobody's
    state().next()
    state().played(2 * MIN)
    expect(state().session?.playedMs).toEqual([6 * MIN, 2 * MIN, 0])
  })

  it('finishes from any thing, over its result', () => {
    const { state, at, asked, saveMinutes } = setup()
    state().start('normal')
    state().played(21 * MIN)
    asked()
    state().finish()
    expect(at()).toEqual(['easy', 'finished'])
    expect(asked()).toEqual(['finish easy'])
    expect(saveMinutes).toHaveBeenCalled()
    state().next()
    expect(at()).toBeNull()
    expect(asked()).toEqual(['close easy'])
  })

  it('finishes with only the total where there is nothing to show', () => {
    const waiting = setup({ goal: { kind: 'course' } })
    waiting.state().start('normal')
    waiting.state().next()
    waiting.state().next()
    waiting.asked()
    waiting.state().finish()
    expect(waiting.at()).toEqual(['course', 'finished', 'bare'])
    expect(waiting.asked()).toEqual([]) // it was never opened

    const none = setup({ results: [] })
    none.state().start('normal')
    none.state().finish()
    expect(none.at()).toEqual(['easy', 'finished', 'bare'])
  })

  it('leaves by End and Home, or by End with nothing played', () => {
    const { state, at } = setup()
    state().start('normal')
    state().end()
    expect(at()).toEqual(['easy', 'result'])
    state().again()
    expect(at()).toEqual(['easy', 'playing'])
    state().end()
    state().leave()
    expect(at()).toBeNull()

    const none = setup({ results: [] })
    none.state().start('normal')
    none.state().end()
    expect(none.at()).toBeNull()
  })

  it('waits for a key before Course, whose music would begin by itself', () => {
    const { state, at, hold, asked } = setup({ goal: { kind: 'course' } })
    state().start('normal')
    state().next()
    hold(60)
    asked()
    state().next()
    expect(at()).toEqual(['course', 'waiting'])
    expect(asked()).toEqual(['close easy'])
    hold(60, 64) // the hands were never up
    expect(at()).toEqual(['course', 'waiting'])
    hold()
    hold(62)
    expect(at()).toEqual(['course', 'playing'])
    expect(asked()).toEqual(['open course'])
  })

  it('opens Course at once when Start was for it', () => {
    const { state, at } = setup({ goal: { kind: 'course' } })
    state().start('short')
    expect(at()).toEqual(['course', 'playing'])
  })

  it('passes over a piece another window removed meanwhile', () => {
    const normal = setup({ gone: ['piece'] })
    normal.state().start('normal')
    normal.state().next()
    normal.state().next()
    expect(normal.at()).toEqual(['pick', 'playing'])
    expect(normal.asked()).not.toContain('open piece')

    // The last thing of a short one, so there is only the total.
    const short = setup({ gone: ['piece'] })
    short.state().start('short')
    expect(short.at()).toEqual(['piece', 'finished', 'bare'])
    short.state().next()
    expect(short.at()).toBeNull()
  })

  it('passes over a thing that still waits', () => {
    const { state, at, asked } = setup({ goal: { kind: 'course' } })
    state().start('normal')
    state().next()
    state().next()
    asked()
    state().next()
    expect(at()).toEqual(['pick', 'playing'])
    expect(asked()).toEqual(['open pick'])
  })
})

describe('whose turn it is', () => {
  const first = ({ state }: ReturnType<typeof setup>) => {
    state().start('normal')
    const thing = state().session?.things[0]
    return thing?.kind === 'easy' ? thing.easy : null
  }

  it('moves on once an easy start was played or passed over', () => {
    const routine = setup()
    const { state, saved } = routine
    expect(first(routine)).toBe('chords')
    state().leave()
    expect(first(routine)).toBe('chords') // opened, and left without a key
    state().played(1000)
    expect(saved.record.lastEasy).toBe('chords')
    state().leave()
    expect(first(routine)).toBe('reading')
    state().next()
    state().leave()
    expect(first(routine)).toBe('songsByEar') // no scales passed
  })
})
