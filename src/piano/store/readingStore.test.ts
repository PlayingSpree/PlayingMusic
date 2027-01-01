import { describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from '../../shared/testing'
import { InMemoryComboStats } from '../practice'
import {
  AppStorage,
  InMemoryBestStreak,
  InMemoryDailyActivity,
  InMemoryPresetProgress,
  PersistedReading,
  type ReadingChoices,
} from '../storage'
import { createPracticeStore } from './practiceStore'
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
  // Who else hears the keys, as practiceStore does in the app.
  let alongside: (held: ReadonlySet<number>) => void = () => {}
  const hold = (...notes: number[]) => {
    alongside(new Set(notes))
    state().onHeldChange(new Set(notes))
  }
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
  // Hands up, a look at the grade, and one key.
  const goOn = () => {
    hold()
    runTo(now + 600)
    hold(30)
    hold()
    runTo(now + 300)
  }
  // Plays what is left of the page, a beat a second.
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
    goOn,
    runTo,
    now: () => now,
    alongside: (hears: typeof alongside) => {
      alongside = hears
    },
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
    const { state, session, hold, playPage, runTo, now, saved } = setup()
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
    expect(session().armed).toBe(false)
    runTo(now() + 600)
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
    const { state, playPage, goOn } = setup(5, 3)
    state().start()
    for (let page = 0; page < 3; page++) {
      playPage()
      goOn()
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
    const { state, session, playPage, goOn, hold } = setup()
    state().start()
    state().end()
    expect(state()).toMatchObject({ session: null, report: null })

    state().start()
    playPage()
    goOn()
    hold(20)
    expect(session().follow.slips).toBe(1)
    state().end()
    expect(state().report?.tally).toMatchObject({ pages: 1 })
  })

  it('sets its own length aside in the routine, and keeps it (§6.13)', () => {
    const { state, playPage, goOn, saved } = setup(5, 3)
    state().start({ inRoutine: true })
    for (let page = 0; page < 5; page++) {
      playPage()
      goOn()
    }
    expect(state().report).toBeNull()
    state().end()
    expect(state().report?.tally).toMatchObject({ pages: 5 })
    expect(saved.record.length).toBe(3)
    state().start()
    expect(state().inRoutine).toBe(false)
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
    const { state, session, playPage, goOn, saved } = setup(5, 3, {
      again: true,
    })
    state().start()
    const page = playPage()
    goOn()
    expect(session()).toMatchObject({ go: 2, page, graded: null })
    expect(session().first?.grade).toBe('S')
    playPage()
    expect(session()).toMatchObject({ go: 2, done: 1 })
    expect(session().tally.pages).toBe(1)
    expect(saved.record.days['2026-12-23']?.[5]?.pages).toBe(1)
    goOn()
    expect(session().go).toBe(1)
    expect(session().page).not.toEqual(page)
  })

  it('counts the second go’s minutes, and never saves its result', () => {
    const s = setup(5, 3, { again: true })
    const { state, session, playPage, goOn, now, saved, hold } = s
    // The minutes are practiceStore's, which hears every key a page does.
    const activity = new InMemoryDailyActivity()
    const practice = createPracticeStore({
      stats: new InMemoryComboStats(),
      activity,
      progress: new InMemoryPresetProgress(),
      bestStreak: new InMemoryBestStreak(),
      memory: { load: () => null, save: () => {} },
      now,
    })
    s.alongside(practice.getState().onHeldChange)
    const minutes = () => {
      practice.getState().refreshGoal() // which saves what was played so far
      return activity.todayMinutes()
    }
    state().start()
    playPage()
    goOn()
    expect(session().go).toBe(2)
    const [before, record, tally] = [minutes(), saved.record, session().tally]
    const start = now()
    // Badly enough that a saved second go would show.
    hold(20)
    hold()
    playPage()
    expect(session()).toMatchObject({ go: 2, graded: {} })
    expect(session().graded?.grade).not.toBe('S')
    expect(minutes() - before).toBeCloseTo((now() - start) / 60_000, 1)
    expect(minutes() - before).toBeGreaterThan(0.3)
    expect(saved.record).toBe(record)
    expect(session().tally).toBe(tally)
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

describe('any key going on', () => {
  const beat = { beat: true, tempo: 60 }
  type Setup = ReturnType<typeof setup>
  const notesOf = ({ session }: Setup, i: number) =>
    session().spots[i]?.notes.map(({ note }) => note.midi) ?? []

  // Plays a page to the beat of 60 this far behind it, each note for a share of
  // its length, and on past the page's end if it is graded meanwhile.
  const playLate = (s: Setup, late: number, share: number) => {
    s.hold()
    s.hold(30)
    s.hold()
    const { page, spots } = s.session()
    const downbeat = s.now() + page.score.time.beats * 1000
    const at = spots.map((spot) => downbeat + (spot.at / 12) * 1000 + late)
    let seen = 0
    spots.forEach((_, i) => {
      const notes = notesOf(s, i)
      s.runTo(at[i] ?? 0)
      s.hold(...notes)
      if (s.session().page !== page || s.session().go !== 1) seen = -1
      s.runTo((at[i] ?? 0) + share * ((at[i + 1] ?? at[i] ?? 0) - (at[i] ?? 0)))
      s.hold()
    })
    return seen
  }

  it.each([
    [1400, 0.98],
    [1400, 0.3],
    [2400, 0.3],
    [600, 0.1],
    [4000, 0.98],
  ])(
    'leaves the grade up while a player %i ms behind plays to the end',
    (late, share) => {
      for (const again of [false, true]) {
        for (let level = 1; level <= 4; level++) {
          const s = setup(level, null, { ...beat, again })
          s.state().start()
          for (let page = 0; page < 5; page++) {
            const { seed } = s.session().page
            expect(playLate(s, late, share)).toBe(0)
            expect(s.session().page.seed).toBe(seed)
            expect(s.session().graded).not.toBeNull()
            // Done playing, one key goes on.
            s.runTo(s.now() + 2500)
            expect(s.session().armed).toBe(true)
            s.state().skipGo()
          }
        }
      }
    },
  )

  it('takes one press when the hands were up before the page ended', () => {
    const s = setup(1, 3, beat)
    s.state().start()
    const { seed } = s.session().page
    s.playToBeat()
    expect(s.session().graded).not.toBeNull()
    s.runTo(s.now() + 100)
    s.hold(30)
    expect(s.session().page.seed).not.toBe(seed)
  })

  it('takes one press after a last note that was missed', () => {
    const s = setup(1, 3, beat)
    s.state().start()
    const { seed, spots } = { ...s.session().page, spots: s.session().spots }
    s.playToBeat([spots.length - 1])
    // It may still be coming.
    s.hold(30)
    s.hold()
    expect(s.session().page.seed).toBe(seed)
    s.runTo(s.now() + 2000)
    s.hold(30)
    expect(s.session().page.seed).not.toBe(seed)
  })

  it('doesn’t make a player wait longer for trying too soon', () => {
    const s = setup()
    s.state().start()
    const { seed } = s.session().page
    s.playPage()
    s.hold()
    const graded = s.now()
    // Tapping away, never half a second between two taps.
    while (s.session().page.seed === seed && s.now() < graded + 5000) {
      s.runTo(s.now() + 200)
      s.hold(30)
      s.runTo(s.now() + 200)
      s.hold()
    }
    expect(s.now() - graded).toBeLessThan(1100)
  })

  it('never goes on under a key still held', () => {
    const s = setup()
    s.state().start()
    s.playPage()
    s.hold()
    const { seed } = s.session().page
    s.runTo(s.now() + 300)
    s.hold(30)
    s.runTo(s.now() + 600)
    expect(s.session().armed).toBe(false)
    s.hold(30, 32)
    expect(s.session().page.seed).toBe(seed)
  })

  it.each([5, 60, 200])(
    'keeps a second key %i ms later off the next page',
    (gap) => {
      const s = setup()
      s.state().start()
      s.playPage()
      s.hold()
      s.runTo(s.now() + 600)
      s.hold(30)
      s.runTo(s.now() + gap)
      s.hold(30, 32)
      s.runTo(s.now() + 1000)
      s.hold(32)
      s.hold()
      expect(s.session()).toMatchObject({
        graded: null,
        follow: { position: 0, slips: 0, wrong: [] },
      })
      // The same key counts once it is pressed for the page.
      s.hold(32)
      expect(s.session().follow.slips).toBe(1)
    },
  )

  it('doesn’t start the count with a second key', () => {
    const s = setup(1, 3, beat)
    s.state().start()
    s.playToBeat()
    s.runTo(s.now() + 600)
    s.hold(60)
    s.hold(60, 64)
    s.hold()
    expect(s.session()).toMatchObject({
      graded: null,
      clock: { phase: 'ready' },
    })
    s.runTo(s.now() + 600)
    s.hold(60)
    expect(s.session().clock?.phase).toBe('counting')
  })

  it('goes on the same way while finding a level', () => {
    const s = setup(2)
    s.state().findLevel()
    s.playPage()
    s.goOn()
    expect(s.session()).toMatchObject({ finding: true, done: 1, graded: null })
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

describe('all three switches together', () => {
  it('vanishes, keeps the beat and goes again, and saves the first go', () => {
    const { state, session, hold, playToBeat, goOn, runTo, now, saved } = setup(
      5,
      1,
      { vanish: true, again: true, beat: true, tempo: 60 },
    )
    state().start()
    const { page } = session()
    expect(state()).toMatchObject({ vanish: true, again: true, beat: true })
    playToBeat([2, 5])
    const first = session().graded
    expect(session()).toMatchObject({ go: 1, done: 1 })
    expect(first?.result.misread).toHaveLength(2)
    const { record } = saved

    // The second go stands still, whole, until a key of its own.
    goOn()
    expect(session()).toMatchObject({
      go: 2,
      page,
      first,
      graded: null,
      clock: { phase: 'ready' },
    })
    expect(barsEntered(session())).toBe(0)
    hold(30)
    hold()
    const { beats } = page.score.time
    // Bars go with the beat, played or not.
    runTo(now() + beats * 1000 + 100)
    expect(barsEntered(session())).toBe(1)
    runTo(now() + beats * 1000)
    expect(barsEntered(session())).toBe(2)
    runTo(now() + 60_000)
    expect(session().graded?.grade).toBe('F')
    expect(session()).toMatchObject({ go: 2, done: 1, first })
    expect(saved.record).toBe(record)

    runTo(now() + 2000)
    hold(30)
    expect(state().session).toBeNull()
    expect(state().report?.tally).toEqual(first?.result.tally)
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

describe('a page without marks', () => {
  const unmarked = (level: number, choices: Partial<ReadingChoices> = {}) =>
    setup(level, 3, { unmarked: true, ...choices })
  // Plays the page at a beat a second, with a wrong key for one of the notes at
  // some of the spots, or nothing at all.
  const playWith = (
    { session, hold, sleep }: ReturnType<typeof setup>,
    instead: (i: number) => 'wrong' | 'nothing' | null,
  ) => {
    let last = 0
    session().spots.forEach((spot, i) => {
      sleep(((spot.at - last) / 12) * 1000)
      last = spot.at
      const notes = spot.notes.map(({ note }) => note.midi)
      const how = instead(i)
      if (how === 'nothing') return
      hold()
      hold(...(how === 'wrong' ? [...notes.slice(1), 31] : notes))
    })
  }
  const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

  it.each(LEVELS)('goes on past wrong keys, at level %i', (level) => {
    const page = unmarked(level)
    page.state().start()
    const wrong = (i: number) => i % 7 === 3
    playWith(page, (i) => (wrong(i) ? 'wrong' : null))
    const { graded, spots } = page.session()
    expect(graded?.result.misread.map(({ spot }) => spot)).toEqual(
      spots.flatMap((_, i) => (wrong(i) ? [i] : [])),
    )
  })

  it.each(LEVELS)('finds its place after notes left out, at %i', (level) => {
    const page = unmarked(level)
    page.state().start()
    // All but the last, which it waits for.
    const { length } = page.session().spots
    const out = (i: number) => i % 9 === 4 && i < length - 1
    playWith(page, (i) => (out(i) ? 'nothing' : null))
    page.runTo(page.now() + 5000)
    const { graded, spots } = page.session()
    const left = spots.filter((_, i) => out(i)).length
    // Of two alike it can't tell which was left out, but only how many.
    expect(graded?.result.misread).toHaveLength(left)
    expect(graded?.result.tally.right).toBe(spots.length - left)
  })

  it('is graded as any other when it was right', () => {
    const page = unmarked(5)
    page.state().start()
    page.playPage()
    expect(page.session().graded?.grade).toBe('S')
    expect(page.session().graded?.result.faults).toEqual([])
  })

  it('can be graded where the player lost their place', () => {
    const page = unmarked(5)
    page.state().start()
    page.state().gradeNow()
    expect(page.session().graded).toBeNull() // nothing played yet
    const [first] = page.session().spots
    page.hold(...(first?.notes.map(({ note }) => note.midi) ?? []))
    page.state().gradeNow()
    const { graded, spots, done } = page.session()
    expect(done).toBe(1)
    expect(graded?.result.tally).toMatchObject({
      spots: spots.length,
      right: 1,
    })
  })

  // Keys one at a time, as a keyboard sends a chord's.
  const pressEach = (
    { hold, runTo, now }: ReturnType<typeof setup>,
    keys: readonly number[],
  ) => {
    keys.forEach((_, i) => {
      hold(...keys.slice(0, i + 1))
      runTo(now() + 10)
    })
    hold()
    runTo(now() + 400)
  }
  const keysOf = ({ session }: ReturnType<typeof setup>) =>
    session().spots.map(({ notes }) => notes.map(({ note }) => note.midi))

  it.each(LEVELS)(
    'has one mistake for a key put right before the last notes, at %i',
    (level) => {
      const page = unmarked(level, { length: null })
      page.state().start()
      for (let i = 0; i < 20; i++) {
        const keys = keysOf(page)
        const wrong = Math.max(...(keys.at(-2) ?? [])) + 2
        keys.slice(0, -2).forEach((each) => pressEach(page, each))
        pressEach(page, [wrong])
        keys.slice(-2).forEach((each) => pressEach(page, each))
        page.runTo(page.now() + 2500)
        expect(page.session().graded?.result.misread).toHaveLength(1)
        page.goOn()
      }
    },
  )

  it('ends when one of two last notes alike was left out', () => {
    const page = unmarked(1, { length: null })
    page.state().start()
    const isAlike = () => {
      const [a, b] = keysOf(page).slice(-2)
      return a?.join() === b?.join()
    }
    for (let i = 0; i < 200 && !isAlike(); i++) {
      page.playPage()
      page.goOn()
    }
    expect(isAlike()).toBe(true)
    keysOf(page)
      .slice(0, -1)
      .forEach((each) => pressEach(page, each))
    expect(page.session().graded).toBeNull()
    page.runTo(page.now() + 4000)
    expect(page.session().graded?.result.misread).toHaveLength(1)
  })

  it('stays the page it was when another window changes the choice', () => {
    const page = setup()
    page.state().start()
    page.saved.choose({ unmarked: true })
    page.state().adoptSaved()
    expect(page.state().unmarked).toBe(true)
    expect(page.session().unmarked).toBe(false)
    page.hold(30)
    expect(page.session().follow).toMatchObject({ position: 0, slips: 1 })
    page.state().start()
    expect(page.session().unmarked).toBe(true)
  })

  it('waits as ever while finding a level', () => {
    const page = unmarked(5)
    page.state().findLevel()
    page.hold(30)
    expect(page.session().follow).toMatchObject({ position: 0, slips: 1 })
  })
})
