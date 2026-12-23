import { describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from '../../shared/testing'
import { AppStorage, PersistedReading, type ReadingChoices } from '../storage'
import { barsEntered, createReadingStore, scoreSound } from './readingStore'

function setup(
  level = 5,
  length: number | null = 3,
  choices: Partial<ReadingChoices> = {},
) {
  const storage = new AppStorage(fakeBrowser().open())
  const saved = new PersistedReading(storage, () => '2026-12-23')
  saved.choose({ level, length, ...choices })
  let now = 0
  let seed = 0
  const play = vi.fn()
  const silence = vi.fn()
  const click = vi.fn()
  const store = createReadingStore({
    saved,
    now: () => now,
    seed: () => seed++,
    play,
    silence,
    click,
    today: () => '2026-12-23',
    random: () => 0,
  })
  const state = () => store.getState()
  const session = () => {
    const current = state().session
    if (current === null) throw new Error('no session')
    return current
  }
  const hold = (...notes: number[]) => state().onHeldChange(new Set(notes))
  // Plays what is left of the page, a beat a second.
  // Moves the clock on as the Stage does, a frame at a time.
  const runTo = (ms: number) => {
    while (now < ms) {
      now = Math.min(ms, now + 20)
      state().tick()
    }
  }
  // Plays a page to a beat of 60, but for the spots left out.
  const playToBeat = (leaveOut: number[] = []) => {
    const { page, spots } = session()
    hold()
    hold(30)
    hold()
    const { beats } = page.score.time
    const downbeat = now + beats * 1000
    spots.forEach((spot, i) => {
      runTo(downbeat + (spot.at / 12) * 1000)
      if (leaveOut.includes(i)) return
      hold(...spot.notes.map(({ note }) => note.midi))
      hold()
    })
    runTo(now + 1000)
  }
  const playPage = () => {
    const { page, spots } = session()
    const start = now
    for (const spot of spots.slice(session().follow.position)) {
      now = start + 1000 + (spot.at / 12) * 1000
      hold()
      hold(...spot.notes.map(({ note }) => note.midi))
    }
    return page
  }
  return {
    store,
    saved,
    storage,
    state,
    session,
    hold,
    playPage,
    playToBeat,
    runTo,
    click,
    sleep: (ms: number) => {
      now += ms
    },
    play,
    silence,
  }
}

describe('a reading session', () => {
  it('starts only once there is a level', () => {
    const { storage } = setup()
    const store = createReadingStore({
      saved: new PersistedReading(new AppStorage(fakeBrowser().open())),
      silence: () => {},
    })
    store.getState().start()
    expect(store.getState().session).toBeNull()
    expect(storage.state.reading.level).toBe(5)
  })

  it('grades a page and goes on once the hands have been up', () => {
    const { state, session, hold, playPage, saved } = setup()
    state().start()
    const first = playPage()
    expect(session().graded?.grade).toBe('S')
    expect(session()).toMatchObject({ done: 1, armed: false })
    expect(saved.record.days['2026-12-23']?.[5]?.pages).toBe(1)

    // Another key while the last chord is still down doesn't skip the grade.
    const last =
      session()
        .spots.at(-1)
        ?.notes.map(({ note }) => note.midi) ?? []
    hold(...last, 90)
    expect(session().graded).not.toBeNull()
    hold()
    expect(session().armed).toBe(true)

    // The key that goes on isn't the next page's first note.
    hold(30)
    expect(session().graded).toBeNull()
    expect(session().page.seed).not.toBe(first.seed)
    expect(session().follow).toMatchObject({ position: 0, slips: 0 })
  })

  it('shows a wrong key and waits', () => {
    const { state, session, hold } = setup()
    state().start()
    hold(20)
    expect(session().follow).toMatchObject({
      position: 0,
      slips: 1,
      wrong: [20],
    })
  })

  it('ends in a Report after its pages', () => {
    const { state, playPage, hold } = setup(5, 3)
    state().start()
    for (let page = 0; page < 3; page++) {
      playPage()
      hold()
      hold(30)
      hold()
    }
    expect(state().session).toBeNull()
    expect(state().report).toMatchObject({
      level: 5,
      grade: 'S',
      lifetimePages: 3,
      tally: { pages: 3 },
    })
  })

  it('leaves an unfinished page out of the Report, and none is no Report', () => {
    const { state, session, playPage, hold } = setup()
    state().start()
    state().end()
    expect(state()).toMatchObject({ session: null, report: null })

    state().start()
    playPage()
    hold()
    hold(30)
    hold(20)
    expect(session().follow.slips).toBe(1)
    state().end()
    expect(state().report?.tally).toMatchObject({ pages: 1 })
  })

  it('goes on without end when no length is set', () => {
    const { state, session, playPage } = setup(1, null)
    state().start()
    for (let page = 0; page < 15; page++) {
      playPage()
      state().next()
    }
    expect(session().done).toBe(15)
  })

  it('plays a graded page, and stops when it goes on', () => {
    const { state, playPage, play, silence } = setup()
    state().start()
    state().listen()
    expect(play).not.toHaveBeenCalled()
    playPage()
    state().listen()
    expect(play).toHaveBeenCalledTimes(1)
    silence.mockClear()
    state().next()
    expect(silence).toHaveBeenCalled()
  })

  it('takes nothing from chords, scales or Daily', () => {
    const { state, storage, playPage } = setup()
    const { reading: _, ...before } = storage.state
    state().start()
    playPage()
    const { reading: __, ...after } = storage.state
    expect(after).toEqual(before)
  })
})

describe('one more go', () => {
  it('deals the same page again, and saves only the first', () => {
    const { state, session, playPage, hold, saved } = setup(5, 3, {
      again: true,
    })
    state().start()
    const page = playPage()
    hold()
    hold(30)
    expect(session()).toMatchObject({ go: 2, page, graded: null })
    expect(session().first?.grade).toBe('S')
    playPage()
    expect(session()).toMatchObject({ go: 2, done: 1 })
    expect(session().tally.pages).toBe(1)
    expect(saved.record.days['2026-12-23']?.[5]?.pages).toBe(1)
    hold()
    hold(30)
    expect(session().go).toBe(1)
    expect(session().page).not.toEqual(page)
  })

  it('can be passed over', () => {
    const { state, session, playPage } = setup(5, 3, { again: true })
    state().start()
    const page = playPage()
    state().skipGo()
    expect(session()).toMatchObject({ go: 1, done: 1 })
    expect(session().page).not.toEqual(page)
  })
})

describe('bars vanishing', () => {
  it('takes each bar as its first notes are played', () => {
    const { state, session, hold } = setup(3)
    state().start()
    expect(barsEntered(session())).toBe(0)
    hold(...(session().spots[0]?.notes.map(({ note }) => note.midi) ?? []))
    expect(barsEntered(session())).toBe(1)
  })
})

describe('keeping the beat', () => {
  const beat = { beat: true, tempo: 60 }

  it('waits for a key, counts a bar in, and plays on', () => {
    const { state, session, hold, runTo, click } = setup(1, 3, beat)
    state().start()
    runTo(5000)
    expect(session().clock).toEqual({ phase: 'ready', count: 0 })
    hold(30)
    hold()
    expect(session().clock).toEqual({ phase: 'counting', count: 1 })
    runTo(8100)
    expect(session().clock).toEqual({ phase: 'counting', count: 4 })
    runTo(9100)
    expect(session().clock?.phase).toBe('playing')
    expect(click.mock.calls.map(([accented]) => accented)).toEqual([
      true,
      false,
      false,
      false,
      true,
    ])
  })

  it('grades what was played, and goes past what wasn’t', () => {
    const { state, session, playToBeat } = setup(5, 3, beat)
    state().start()
    playToBeat()
    expect(session().graded?.grade).toBe('S')
    state().next()
    playToBeat([2, 5])
    const { graded, spots } = session()
    expect(graded?.result.tally.right).toBe(spots.length - 2)
    expect(graded?.result.misread.map(({ spot }) => spot)).toEqual([2, 5])
    // The tempo was the app's, so it is no pace of the player's.
    expect(graded?.result.tally.ms).toBe(0)
  })

  it('counts in again after the computer slept', () => {
    const { state, session, hold, runTo, sleep } = setup(1, 3, beat)
    state().start()
    hold(30)
    hold()
    runTo(5500)
    sleep(60_000)
    state().tick()
    expect(session().clock?.phase).toBe('ready')
    expect(session().graded).toBeNull()
  })
})

describe('Find my level', () => {
  it('reads five short pages, grades none, and sets the level', () => {
    const { state, session, playPage, saved } = setup(2)
    state().findLevel()
    for (let page = 0; page < 5; page++) {
      expect(session().finding).toBe(true)
      expect(session().page.score.bars).toHaveLength(4)
      if (session().page.level > 6) state().tooHard()
      else {
        playPage()
        state().next()
      }
    }
    expect(state()).toMatchObject({ session: null, found: 6, level: 6 })
    expect(saved.record.days).toEqual({})
  })

  it('leaves the level alone when it is ended', () => {
    const { state } = setup(2)
    state().findLevel()
    state().end()
    expect(state()).toMatchObject({
      session: null,
      report: null,
      found: null,
      level: 2,
    })
  })
})

describe('the Report', () => {
  it('offers the next level, and moves only when told to', () => {
    const { state, playPage } = setup(5, null)
    state().start()
    for (let page = 0; page < 4; page++) {
      playPage()
      if (page < 3) state().next()
    }
    state().end()
    expect(state().report).toMatchObject({ offer: 'up', baseline: null })
    expect(state().level).toBe(5)
    state().takeOffer()
    expect(state().level).toBe(6)
    expect(state().report?.offer).toBeNull()
  })
})

describe('scoreSound', () => {
  it('plays every note, in time', () => {
    const { state, session } = setup()
    state().start()
    const { page, spots } = session()
    const sound = scoreSound(page.score)
    expect(sound).toHaveLength(spots.flatMap((spot) => spot.notes).length)
    expect(sound[0]?.atMs).toBe(0)
    const beat = page.score.time.beatValue === 8 ? 60_000 / 54 : 60_000 / 72
    const perTick = beat / (page.score.time.beatValue === 8 ? 18 : 12)
    const last = Math.max(...sound.map((note) => note.atMs))
    expect(last).toBeCloseTo((spots.at(-1)?.at ?? 0) * perTick)
  })
})
