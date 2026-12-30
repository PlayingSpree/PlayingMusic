import { describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from '../../shared/testing'
import {
  leftHandNote,
  rightHandNotes,
  type Part,
  type RhythmId,
  type RunSound,
} from '../practice/course'
import { keysFor, type KeyPress } from '../practice/course/testing'
import { layBars } from '../practice/course/run'
import { getRhythm } from '../practice/course/patterns'
import { msPerCount } from '../practice/course/tempos'
import { AppStorage, PersistedCourse } from '../storage'
import { parseBars } from '../theory'
import { createCourseStore, type CourseSession } from './courseStore'

// How a player goes about each bar of the lesson, or of the chart.
type How = (bar: { index: number; part: Part }) => Part | 'bad'

// A sitting at a keyboard. The sound comes out `lag` ms after it is made, the
// player follows what is heard, and the screen draws at an uneven rate.
function setup({
  lag = 40,
  today = '2026-12-23',
  goal = 10,
  browser = fakeBrowser(),
} = {}) {
  const day = { today }
  const saved = new PersistedCourse(
    new AppStorage(browser.open()),
    () => day.today,
  )
  let perf = 10_000
  let asleep = 0
  const sounds: RunSound[] = []
  const silence = vi.fn()
  // What is heard now, and what the device has taken.
  const heard = (time: number) => time * 1 + 5000 + asleep
  const store = createCourseStore({
    saved,
    clock: {
      sync: () => {},
      now: () => heard(perf),
      at: heard,
      made: () => heard(perf) + lag,
    },
    minutes: () => goal,
    own: () => [],
    random: () => 0,
    sound: (sound) => {
      // Every sound reaches the device in time.
      expect(sound.at).toBeGreaterThan(heard(perf) + lag)
      sounds.push(sound)
    },
    silence,
  })
  const state = () => store.getState()
  const session = () => {
    const current = state().session
    if (current === null) throw new Error('no session')
    return current
  }
  const hold = (...notes: number[]) =>
    state().onHeldChange(new Set(notes), perf)
  const queue: { time: number; note: number }[] = []
  const press = (keys: readonly KeyPress[]) => {
    for (const { note, at } of keys) {
      queue.push({ time: at - 5000 - asleep, note })
    }
    queue.sort((a, b) => a.time - b.time)
  }
  // One frame. Keys are told of up to a frame after they moved.
  let frame = 0
  const tick = () => {
    perf += [16, 17, 16, 34, 16, 50][frame++ % 6] ?? 16
    while ((queue[0]?.time ?? Infinity) <= perf) {
      const key = queue.shift()
      if (!key) break
      state().onHeldChange(new Set([key.note]), key.time)
      state().onHeldChange(new Set(), key.time)
    }
    state().tick()
  }
  const phase = (): CourseSession['phase'] => session().phase
  // Plays the lesson, bar after bar, until it leads on or `bars` are over.
  const playLesson = (how: How, bars = Infinity) => {
    const seen: string[] = []
    let done = -1
    for (let i = 0; i < 200_000; i++) {
      const now = session()
      if (now.phase !== 'learning') break
      const { bar } = now.position
      if (bar.index >= bars) break
      if (bar.index > done) {
        done = bar.index
        seen.push({ none: '·', right: 'R', both: 'B' }[bar.part])
        const next = now.next ?? bar
        // Each bar is known by the time the one before it begins.
        for (const b of bar.index === 0 ? [bar, next] : [next]) {
          const kind = how(b)
          if (kind === 'none') continue
          press(
            keysFor(b, {
              hands: kind === 'right' ? ['rh'] : ['rh', 'lh'],
              ...(kind === 'bad' && { off: 280 }),
            }),
          )
        }
      }
      tick()
    }
    return seen.join('')
  }
  const wait = (ms: number) => {
    const until = perf + ms
    while (perf < until) tick()
  }
  // Plays the chart but for some bars.
  const playChart = (skip: readonly number[] = []) => {
    const { part: own, beatsPerMinute } = session()
    // The hands have to have been up for a while.
    wait(1600)
    hold()
    hold(30)
    const startAt = heard(perf) + lag + 150
    hold()
    const { meter } = getRhythm(own.rhythm)
    const countMs = msPerCount(meter, beatsPerMinute)
    layBars(getRhythm(own.rhythm), own.piece.bars).forEach((bar, i) => {
      if (skip.includes(i)) return
      const at = startAt + (i + 1) * meter.counts * countMs
      press(
        keysFor({
          ...bar,
          meter,
          beatsPerMinute,
          part: 'both',
          index: i,
          at,
          countMs,
        }),
      )
    })
    for (let i = 0; i < 100_000 && phase() === 'playing'; i++) tick()
  }
  // Goes round the change that held the play back, late in some of the bars.
  const playLoop = (late: readonly number[] = []) => {
    let done = 0
    for (let i = 0; i < 100_000; i++) {
      const now = session()
      if (now.phase !== 'change') break
      for (const bar of [now.position.bar, now.next]) {
        if (!bar || bar.index <= done) continue
        done = bar.index
        press(keysFor(bar, late.includes(bar.index) ? { off: 280 } : {}))
      }
      tick()
    }
    return done
  }
  return {
    playLoop,
    wait,
    browser,
    saved,
    state,
    session,
    phase,
    hold,
    tick,
    playLesson,
    playChart,
    sounds,
    silence,
    day,
    sleep: (ms: number) => {
      perf += ms
    },
  }
}

const asAsked: How = ({ part }) => part

const at = (id: string, options?: Parameters<typeof setup>[0]) => {
  const course = setup(options)
  course.state().watch(id)
  return course
}

describe('the lesson list', () => {
  it('has nothing to start before the player has a place', () => {
    const { state } = setup()
    expect(state().plan).toBeNull()
    state().start()
    expect(state().session).toBeNull()
  })

  it('plans the new lesson, and shows what Start will play', () => {
    const { state, session } = at('half-beat-bounce')
    const { plan } = state()
    expect(plan?.parts[0]?.lesson.id).toBe('half-beat-bounce')
    state().start()
    expect(session().part).toBe(plan?.parts[0])
  })

  it('is the same after a reload', () => {
    const { browser, state } = at('half-beat-bounce')
    state().watch('oom-pah')
    const again = setup({ browser })
    expect(again.state().record).toEqual(state().record)
    expect(again.state().plan?.parts[0]?.lesson.id).toBe('half-beat-bounce')
  })
})

describe('learning a rhythm', () => {
  // A phone's speaker, a cable, and Bluetooth headphones.
  it.each([0, 40, 300])(
    'takes a player who is in time through, %i ms of lag',
    (lag) => {
      const { state, playLesson, phase, session } = at('half-beat-bounce', {
        lag,
      })
      state().start()
      const parts = playLesson(asAsked)
      expect(parts).toMatch(/^··RRRB+$/)
      expect(phase()).toBe('ready')
      expect(session()).toMatchObject({
        part: { kind: 'review' },
        before: { kind: 'learned', name: 'Half beat bounce' },
      })
      expect(state().record.tempos).toEqual({ 'half-beat-bounce': 76 })
      // Learned, so Start only plays it from now on.
      expect(state().record.fresh).toEqual([])
    },
  )

  it('takes the left hand back after two bad bars', () => {
    const { state, playLesson, session, sounds } = at('half-beat-bounce')
    state().start()
    const parts = playLesson(
      (bar) => (bar.index === 6 || bar.index === 7 ? 'bad' : bar.part),
      13,
    )
    expect(parts).toBe('··RRRBBBBRRRB')
    const now = session()
    if (now.phase !== 'learning') throw new Error(now.phase)
    // Heard again: the bass, alone.
    const own = sounds.filter((s) => s.kind === 'note' && s.at > 5000 + 10_000)
    expect(own.length).toBeGreaterThan(0)
  })

  it('schedules every beat evenly, however uneven the screen', () => {
    const { state, playLesson, sounds } = at('half-beat-bounce')
    state().start()
    playLesson(asAsked, 5)
    const clicks = sounds.flatMap((s) => (s.kind === 'click' ? [s.at] : []))
    clicks.slice(1).forEach((time, i) => {
      expect(time - (clicks[i] ?? 0)).toBeCloseTo(1000, 6)
    })
  })

  it('can be left for the progression at any time', () => {
    const { state, playLesson, phase, silence } = at('half-beat-bounce')
    state().start()
    playLesson(asAsked, 4)
    silence.mockClear()
    state().goOn()
    expect(phase()).toBe('ready')
    expect(silence).toHaveBeenCalled()
    expect(state().record.fresh).toEqual(['half-beat-bounce'])
  })

  it('starts over when the computer slept', () => {
    const { state, playLesson, session, sleep, tick } = at('half-beat-bounce')
    state().start()
    playLesson(asAsked, 7)
    sleep(60_000)
    tick()
    const now = session()
    if (now.phase !== 'learning') throw new Error(now.phase)
    expect(now.position).toMatchObject({ count: -1 })
    expect(now.position.bar.part).toBe('none')
  })

  it('goes on through a hiccup, with the beat where it was', () => {
    const { state, playLesson, session, sleep, tick, sounds } =
      at('half-beat-bounce')
    state().start()
    playLesson(asAsked, 5)
    sleep(2500)
    for (let i = 0; i < 200; i++) tick()
    const now = session()
    if (now.phase !== 'learning') throw new Error(now.phase)
    expect(now.position.bar.index).toBeGreaterThan(4)
    const clicks = sounds.flatMap((s) => (s.kind === 'click' ? [s.at] : []))
    const beat = (clicks.at(-1) ?? 0) - (clicks[0] ?? 0)
    expect(beat % 1000).toBeCloseTo(0, 6)
  })

  it('learns a version picked on the lesson', () => {
    const { state, session } = at('oom-pah')
    state().practice('oom-pah', 'oom-pah-2')
    expect(session().part.rhythm).toBe('oom-pah-2')
  })
})

describe('learning chords', () => {
  it('goes through them one by one, then into a rhythm', () => {
    const { state, session, hold } = at('d-e-a-b-flat')
    state().start()
    const first = session()
    if (first.phase !== 'chords') throw new Error(first.phase)
    const [d] = first.chords
    if (!d) throw new Error('no chord')
    hold(...rightHandNotes(d))
    expect(session()).toMatchObject({ index: 0 }) // no left hand yet
    hold(...rightHandNotes(d), 61)
    expect(session()).toMatchObject({ index: 0, wrong: [61] })
    hold()
    for (const [i, chord] of first.chords.entries()) {
      expect(session()).toMatchObject({ phase: 'chords', index: i })
      hold(leftHandNote(chord), ...rightHandNotes(chord))
      // Still down: says nothing about the next one.
      if (i < first.chords.length - 1) {
        expect(session()).toMatchObject({ index: i + 1, wrong: [] })
      }
      hold()
    }
    expect(session().phase).toBe('learning')
  })

  it('leads through all of them to a progression with them in it', () => {
    const { state, session, hold, playLesson, phase } = at('d-e-a-b-flat')
    state().start()
    const now = session()
    if (now.phase !== 'chords') throw new Error(now.phase)
    for (const chord of now.chords) {
      hold(leftHandNote(chord), ...rightHandNotes(chord))
      hold()
    }
    playLesson(asAsked)
    expect(phase()).toBe('ready')
    const roots = session()
      .part.piece.bars.flat()
      .map(({ root }) => root.pc)
    expect(roots.some((pc) => [2, 4, 9, 10].includes(pc))).toBe(true)
  })
})

describe('learning shapes', () => {
  it('asks for each of the three, and says when it was another', () => {
    const { state, session, hold, playLesson, phase } = at('inversions')
    state().start()
    const first = session()
    if (first.phase !== 'chords') throw new Error(first.phase)
    expect(first.chords.slice(0, 3).map(({ shape }) => shape)).toEqual([
      'root',
      'middle',
      'backwards',
    ])
    hold(48, 64, 67, 72)
    expect(session()).toMatchObject({ index: 0, otherShape: true, wrong: [] })
    hold()
    for (const chord of first.chords) {
      hold(leftHandNote(chord), ...rightHandNotes(chord))
      hold()
    }
    playLesson(asAsked)
    expect(phase()).toBe('ready')
    // What it leads to.
    expect(first.part.piece.bars.flat().every(({ shape }) => shape)).toBe(true)
  })

  // One chord after the other, each found in some seconds, until New is over.
  const findAll = ({ session, wait, hold }: ReturnType<typeof at>) => {
    const met: number[] = []
    for (let now = session(); now.phase === 'chords'; now = session()) {
      const chord = now.chords[now.index]
      if (!chord) throw new Error('no chord')
      met.push(now.index)
      wait(10_000)
      hold(leftHandNote(chord), ...rightHandNotes(chord))
      hold()
    }
    return met
  }

  it('stops when its time is up, and goes on there the next day', () => {
    const { browser, ...first } = at('inversions', { goal: 5 })
    first.state().start()
    const met = findAll({ browser, ...first })
    // Half of five minutes.
    expect(met).toHaveLength(15)
    expect(first.session()).toMatchObject({
      phase: 'ready',
      part: { kind: 'review' },
      before: { kind: 'paused', name: 'Inversions' },
    })
    first.state().end()
    expect(first.state().record.fresh).toEqual(['inversions'])

    const days = ['2026-12-24', '2026-12-25'].map((today) => {
      const day = setup({ browser, today, goal: 5 })
      day.state().start()
      return { ...day, met: findAll(day) }
    })
    expect(days.map((day) => [day.met[0], day.met.at(-1)])).toEqual([
      [15, 29],
      [30, 32],
    ])
    // All of them met, and with time left they go into the rhythm.
    const last = days[1]
    if (!last) throw new Error('no day')
    last.playLesson(asAsked)
    expect(last.saved.record).toMatchObject({ fresh: [], met: {} })
    // Learned, so from the list it begins at the first again.
    last.state().practice('inversions')
    expect(last.session()).toMatchObject({ phase: 'chords', index: 0 })
  })

  it('goes straight into the rhythm where all of the chords were met', () => {
    const { state, session, hold, saved, phase } = at('d-e-a-b-flat')
    state().practice('d-e-a-b-flat')
    const now = session()
    if (now.phase !== 'chords') throw new Error(now.phase)
    for (const chord of now.chords) {
      hold(leftHandNote(chord), ...rightHandNotes(chord))
      hold()
    }
    state().end()
    expect(saved.record.met).toEqual({ 'd-e-a-b-flat': 4 })
    state().start()
    expect(phase()).toBe('learning')
  })

  it('goes round the circle, and is solid like any lesson', () => {
    const course = at('circle-of-fifths')
    const { state, session, hold, playLesson, playChart, saved } = course
    state().start()
    const first = session()
    if (first.phase !== 'chords') throw new Error(first.phase)
    expect(first.chords).toBe(first.part.piece.round)
    for (const chord of first.chords) {
      hold(leftHandNote(chord), ...rightHandNotes(chord))
      hold()
    }
    playLesson(asAsked)
    // The reviews before it, and then the drill itself.
    while (session().part.kind !== 'play') playChart()
    playChart()
    const now = session()
    if (now.phase !== 'done') throw new Error(now.phase)
    expect(now.results.every(Boolean)).toBe(true)
    expect(saved.record.fresh).toEqual([])
    expect(saved.record.reviews['circle-of-fifths']?.piece).toBe(
      now.part.piece.id,
    )
  })
})

describe('playing a progression', () => {
  const ready = (options?: Parameters<typeof setup>[0]) => {
    const course = at('straight-beat', options)
    course.state().practice('straight-beat')
    course.state().goOn()
    return course
  }

  it('counts in on a key, once the hands have been up', () => {
    const { state, phase, hold, session, sounds, tick, wait } =
      at('straight-beat')
    state().practice('straight-beat')
    hold(60)
    state().goOn()
    hold(60, 64)
    expect(phase()).toBe('ready')
    hold()
    // Still the music's: what is played as it ends starts nothing.
    hold(60)
    expect(phase()).toBe('ready')
    hold()
    wait(1600)
    hold(60)
    expect(session()).toMatchObject({ phase: 'playing', bar: -1 })
    for (let i = 0; i < 100; i++) tick()
    expect(sounds.at(-1)?.kind).toBe('click')
    expect(session()).toMatchObject({ phase: 'playing', bar: -1 })
  })

  it('counts the bars, and lets a slipped one go', () => {
    const { playChart, session, sounds } = ready()
    sounds.length = 0
    playChart([3, 4, 10])
    const end = session()
    if (end.phase !== 'done') throw new Error(end.phase)
    expect(end.score).toEqual({ clean: 13, bars: 16, beatsPerMinute: 60 })
    expect(end.results.flatMap((clean, i) => (clean ? [] : [i]))).toEqual([
      3, 4, 10,
    ])
    // The chords are the player's alone: the app clicks, and has the tune.
    const clicks = sounds.filter(({ kind }) => kind === 'click')
    expect(clicks).toHaveLength(17 * 4)
    expect(sounds.every((s) => s.kind === 'click' || s.tune)).toBe(true)
  })

  it('goes faster after a clean one, and is no solid day below the target', () => {
    const { playChart, session, state } = ready()
    playChart()
    expect(session()).toMatchObject({ upToSpeed: false, nextTempo: 65 })
    expect(state().record.solidDays).toEqual({})
    state().onceMore()
    expect(session()).toMatchObject({ phase: 'ready', beatsPerMinute: 65 })
  })

  it('is solid after two clean days at the target', () => {
    const { saved, state, playChart, session, day } = at('straight-beat')
    saved.setTempo('straight-beat', 90)
    const play = () => {
      state().practice('straight-beat')
      state().goOn()
      playChart()
      expect(session()).toMatchObject({ upToSpeed: true })
      state().end()
    }
    play()
    play()
    expect(state().record.solidDays['straight-beat']).toEqual(['2026-12-23'])
    day.today = '2026-12-24'
    play()
    expect(state().record.solidDays['straight-beat']).toHaveLength(2)
  })

  it('is new no more once it is solid, also when the lesson was skipped', () => {
    const { saved, state, playChart, day } = at('straight-beat')
    saved.setTempo('straight-beat', 90)
    for (const today of ['2026-12-23', '2026-12-24']) {
      expect(state().record.fresh).toEqual(['straight-beat'])
      day.today = today
      state().practice('straight-beat')
      state().goOn()
      playChart()
    }
    expect(state().record.fresh).toEqual([])
  })

  it('counts a lesson with a name of its own', () => {
    const { saved, state, playChart, session } = at('greensleeves')
    saved.setTempo('broken-chord-two-octaves', 50)
    state().practice('greensleeves')
    state().goOn()
    playChart()
    expect(session()).toMatchObject({ upToSpeed: true })
    expect(state().record.solidDays).toEqual({ greensleeves: ['2026-12-23'] })
  })

  it('counts another version for nothing but its tempo', () => {
    const id: RhythmId = 'straight-beat-held'
    const { saved, state, playChart } = at('straight-beat')
    saved.setTempo(id, 90)
    state().practice('straight-beat', id)
    state().goOn()
    playChart()
    expect(state().record.solidDays).toEqual({})
  })

  it('deals another progression the next time', () => {
    const { state, playChart, session } = ready()
    const { id } = session().part.piece
    playChart()
    state().end()
    expect(state().plan?.parts.at(-1)?.piece.id).not.toBe(id)
  })
})

describe('a whole sitting', () => {
  const kinds = (course: ReturnType<typeof setup>) =>
    course.state().plan?.parts.map(({ kind }) => kind)

  it('goes from new to review to play by itself', () => {
    const course = at('half-beat-bounce')
    const { state, session, phase, playLesson, playChart, wait } = course
    expect(kinds(course)).toEqual(['new', 'review', 'review', 'play'])
    state().start()
    playLesson(asAsked)
    expect(session()).toMatchObject({
      phase: 'ready',
      goesOnIn: 6,
      review: { number: 1, of: 2 },
    })
    // Without a key, it counts itself in.
    wait(5000)
    expect(session()).toMatchObject({ phase: 'ready', goesOnIn: 1 })
    wait(1500)
    expect(phase()).toBe('playing')
    // Nobody there: no play is held against the player, and it waits.
    wait(30_000)
    expect(session()).toMatchObject({ phase: 'ready', goesOnIn: null })
    expect(state().record.reviews).toEqual({})
    playChart()
    expect(session()).toMatchObject({
      phase: 'ready',
      review: { number: 2, of: 2 },
      before: { kind: 'reviewed', due: '2026-12-24', score: { clean: 16 } },
    })
    playChart()
    expect(session().part.kind).toBe('play')
    playChart()
    expect(phase()).toBe('done')
    expect(Object.keys(state().record.reviews)).toHaveLength(3)
  })

  it('brings the beat back in a review after two slipped bars', () => {
    const course = at('half-beat-bounce')
    const { state, session, phase, playLesson, tick, wait, hold } = course
    state().start()
    playLesson(asAsked)
    const grid = () => {
      const now = session()
      return now.phase === 'playing' ? now.grid : undefined
    }
    wait(1600)
    hold(30)
    hold()
    let seen = 0
    while (phase() === 'playing' && !grid()) {
      const now = session()
      if (now.phase === 'playing') seen = now.bar
      tick()
    }
    expect(seen).toBe(2)
    expect(grid()?.bar.index).toBe(3)
  })

  it('reviews a pattern of single notes and the blues from memory', () => {
    const { state, saved, session, wait, playChart, tick, hold } = at(
      'triad-blues-alternate',
      { goal: 30 },
    )
    saved.learned('triad-blues-alternate')
    // Only these two are due.
    for (const id of state().record.fresh) saved.learned(id)
    state().refresh()
    state().start()
    const seen: string[] = []
    while (session().part.kind === 'review' && seen.length < 40) {
      const { part } = session()
      seen.push(part.lesson.id)
      if (part.lesson.id === '1-5-123') {
        wait(1600)
        hold(30)
        hold()
        // Nothing of the pattern is up until two bars have slipped.
        let shownAt: number | null = null
        for (let i = 0; i < 5000 && shownAt === null; i++) {
          tick()
          const now = session()
          if (now.phase !== 'playing') break
          if (now.grid) shownAt = now.bar
        }
        expect(shownAt).toBe(2)
        state().end()
        return
      }
      playChart()
    }
    throw new Error(`not reviewed: ${seen.join()}`)
  })

  it('ends the new lesson when its time is up, and keeps it new', () => {
    const course = at('half-beat-bounce', { goal: 1 })
    const { state, session, playLesson } = course
    state().start()
    const bars = playLesson(() => 'bad').length
    // Two minutes, of 4 seconds a bar.
    expect(bars).toBe(30)
    expect(session()).toMatchObject({
      phase: 'ready',
      part: { kind: 'review' },
      before: { kind: 'paused' },
    })
    expect(state().record.fresh).toEqual(['half-beat-bounce'])
  })

  it('goes on with another song while the goal has room for it', () => {
    const course = at('left-note-right-chord', { goal: 10 })
    const { state, session, phase, playChart, saved, wait } = course
    saved.learned('left-note-right-chord')
    state().refresh()
    expect(kinds(course)).toEqual(['play'])
    state().start()
    const songs: string[] = []
    for (let i = 0; i < 20; i++) {
      playChart()
      songs.push(session().part.piece.id)
      const now = session()
      if (now.phase !== 'done' || now.upNext === null) break
      wait(9000)
      expect(phase()).not.toBe('done')
    }
    expect(session()).toMatchObject({ phase: 'done', goesOnIn: null })
    // About a minute each.
    expect(songs.length).toBeGreaterThan(5)
    expect(songs.length).toBeLessThan(11)
  })

  it('is planned for the minutes the routine gives it (§6.13)', () => {
    // How long the new lesson may take, however badly it goes.
    const bars = (goal: number, routineMinutes?: number) => {
      const course = at('half-beat-bounce', { goal })
      course.state().start(routineMinutes)
      return course.playLesson(() => 'bad', 200).length
    }
    const ten = bars(10)
    expect(bars(60, 10)).toBe(ten)
    expect(bars(5, 10)).toBe(ten)
    expect(bars(5)).toBeLessThan(ten)
  })

  it('goes on past those minutes, until it is finished (§6.13)', () => {
    const course = at('left-note-right-chord', { goal: 60 })
    const { state, session, phase, playChart, saved, wait, sounds } = course
    saved.learned('left-note-right-chord')
    state().start(1)
    expect(state().finish()).toBe(false) // nothing played through yet

    state().start(1)
    for (let i = 0; i < 4; i++) {
      playChart()
      expect(session()).toMatchObject({ phase: 'done' })
      expect(session()).not.toMatchObject({ upNext: null })
      wait(9000)
      expect(phase()).not.toBe('done')
    }
    // Stopped in the middle of the fifth: the fourth is shown, and stays.
    expect(state().finish()).toBe(true)
    const heard = sounds.length
    expect(session()).toMatchObject({
      phase: 'done',
      upNext: null,
      goesOnIn: null,
    })
    wait(20_000)
    expect(phase()).toBe('done')
    expect(sounds.length).toBe(heard)
  })

  it('is not planned for a day gone by', () => {
    const { state, day, saved } = at('left-note-right-chord')
    state().watch('c-family')
    saved.learned('left-note-right-chord')
    saved.reviewed('left-note-right-chord', { clean: true, piece: 'x' })
    state().refresh()
    const names = () => state().plan?.parts.map(({ lesson }) => lesson.id)
    expect(names()).toEqual(['c-family', 'c-family'])
    day.today = '2026-12-24'
    state().start()
    expect(names()).toContain('left-note-right-chord')
  })
})

describe('nobody at the piano', () => {
  const ready = (options?: Parameters<typeof setup>[0]) => {
    const course = at('straight-beat', options)
    course.state().practice('straight-beat')
    course.state().goOn()
    return course
  }
  const nothingKept = ({ state, session }: ReturnType<typeof setup>) => {
    expect(session()).toMatchObject({
      phase: 'ready',
      goesOnIn: null,
      before: { kind: 'quiet' },
    })
    expect(state().record.reviews).toEqual({})
    expect(state().record.tempos).toEqual({ 'straight-beat': 60 })
  }

  it('holds nothing against a player called away half-way', () => {
    const course = ready()
    course.playChart([10, 11, 12, 13, 14, 15])
    nothingKept(course)
  })

  it('counts a play that only missed its last bars', () => {
    const { playChart, session } = ready()
    playChart([13, 14, 15])
    expect(session()).toMatchObject({ phase: 'done', score: { clean: 13 } })
  })

  it('lets a player who only listens hear the whole tune', () => {
    const course = ready()
    expect(course.session().part.piece.tune).toBeDefined()
    course.state().goOn()
    course.wait(60_000)
    expect(course.phase()).toBe('playing')
    course.wait(10_000)
    nothingKept(course)
  })

  it('stops after four bars with no tune to hear', () => {
    const course = ready()
    course.state().setTune(false)
    course.state().goOn()
    course.wait(22_000)
    nothingKept(course)
  })

  it('doesn’t go round a change for ever', () => {
    const { session, playChart, wait, hold, phase } = ready()
    playChart([1])
    wait(1600)
    hold(60)
    hold()
    expect(phase()).toBe('change')
    wait(22_000)
    expect(session()).toMatchObject({ phase: 'ready', goesOnIn: null })
  })

  it('isn’t what rests in the bars left to a tune are', () => {
    const id = 'improvising-1-5-123'
    const course = at(id)
    course.state().practice(id)
    course.state().goOn()
    // Drunken Sailor: five bars go by without a key at its end, and two of them
    // ask for nothing.
    course.playChart([12, 14, 15])
    expect(course.session()).toMatchObject({
      phase: 'done',
      score: { clean: 7, bars: 10 },
    })
    course.state().onceMore()
    course.playChart([10, 12, 14, 15])
    expect(course.session()).toMatchObject({ before: { kind: 'quiet' } })
  })

  it('takes the wait for a key out of the sitting', () => {
    const { state, saved, session, playChart, wait } = at(
      'left-note-right-chord',
    )
    saved.learned('left-note-right-chord')
    state().setTune(false)
    state().refresh()
    state().start()
    wait(30_000)
    expect(session()).toMatchObject({ phase: 'ready', goesOnIn: null })
    wait(20 * 60_000)
    playChart()
    const end = session()
    expect(end.phase === 'done' && end.upNext).toBeTruthy()
  })
})

describe('keys around the end of the music', () => {
  it('need the hands up again after it', () => {
    const { state, playLesson, hold, wait, phase } = at('straight-beat')
    state().practice('straight-beat')
    playLesson(asAsked, 4)
    state().goOn()
    // The last chord, held on, and a finger moved.
    hold(60, 64)
    wait(1600)
    hold(60, 65)
    expect(phase()).toBe('ready')
    hold()
    hold(60)
    expect(phase()).toBe('playing')
  })

  it('says the right day when a review ends after midnight', () => {
    const { state, day, playLesson, playChart, session } =
      at('half-beat-bounce')
    state().start()
    playLesson(asAsked)
    day.today = '2026-12-24'
    playChart()
    expect(session()).toMatchObject({ before: { due: '2026-12-25' } })
    expect(state().today).toBe('2026-12-24')
  })
})

describe('the change that held a play back', () => {
  const held = (late: readonly number[]) => {
    const course = at('straight-beat')
    course.state().practice('straight-beat')
    course.state().goOn()
    course.playChart(late)
    return course
  }

  it('is looped on any key, then the song comes once more', () => {
    const { session, phase, hold, wait, playLoop, playChart } = held([1, 5])
    const end = session()
    if (end.phase !== 'done') throw new Error(end.phase)
    expect(end.heldBack).toMatchObject({ kind: 'missed', slips: 2 })
    wait(1600)
    hold(60)
    hold()
    expect(phase()).toBe('change')
    // Slips in its second pass: the count starts again.
    expect(playLoop([3])).toBe(11)
    expect(session()).toMatchObject({
      phase: 'ready',
      part: end.part,
      beatsPerMinute: 60,
    })
    playChart()
    expect(session()).toMatchObject({ phase: 'done', heldBack: null })
    wait(20_000)
    hold(60)
    // Nothing slipped, so nothing comes.
    expect(phase()).toBe('done')
  })

  it('is looped with the key’s notes free for a tune over it', () => {
    const { state, session, hold, wait, playLoop, playChart } =
      at('greensleeves')
    state().practice('greensleeves', 'left-hand-split')
    state().goOn()
    playChart([2])
    expect(session()).toMatchObject({ phase: 'done', heldBack: { slips: 1 } })
    wait(1600)
    hold(60)
    hold()
    const loop = session()
    if (loop.phase !== 'change') throw new Error(loop.phase)
    const { tuneNotes } = loop.part.piece
    expect(loop.next?.freeNotes).toBe(tuneNotes)
    playLoop()
    expect(session()).toMatchObject({ phase: 'ready' })
  })

  it('can be left for the song', () => {
    const { state, hold, wait, phase } = held([1])
    wait(1600)
    hold(60)
    expect(phase()).toBe('change')
    state().goOn()
    expect(phase()).toBe('ready')
  })
})

describe('the tune', () => {
  it('can be switched off, and stays off', () => {
    const { state, playChart, sounds, session, browser } = at('straight-beat')
    const tune = () => sounds.filter((s) => s.kind === 'note' && s.tune).length
    state().practice('straight-beat')
    state().goOn()
    expect(session().part.piece.tune).toBeDefined()
    playChart()
    expect(tune()).toBeGreaterThan(20)
    sounds.length = 0
    state().onceMore()
    state().setTune(false)
    playChart()
    expect(tune()).toBe(0)
    expect(setup({ browser }).state().record.tune).toBe(false)
  })
})

it('plans without a progression that another window deleted', async () => {
  const { data, open } = fakeBrowser()
  const kv = open()
  const listeners: ((event: { key: string }) => void)[] = []
  vi.stubGlobal('localStorage', { getItem: kv.get, setItem: kv.set })
  vi.stubGlobal('document', { addEventListener: () => {} })
  vi.stubGlobal('window', {
    addEventListener: (_: string, listener: (typeof listeners)[number]) =>
      listeners.push(listener),
  })
  vi.resetModules()
  const { courseStore } = await import('./courseStore')
  const { libraryStore } = await import('./libraryStore')
  await import('./practiceStore')
  courseStore.getState().watch('left-note-right-chord')
  const write = (key: string, value: string) => {
    data.set(key, value)
    for (const listener of listeners) listener({ key })
  }
  const before = new Map(data)
  libraryStore.getState().saveProgression({
    id: 'progression-own',
    name: 'Mine',
    mode: 'major',
    key: 0,
    bars: parseBars('I | IV'),
  })
  const [key = ''] = [...data.keys()].filter(
    (k) => data.get(k) !== before.get(k),
  )
  const [without, mine] = [before.get(key) ?? '', data.get(key) ?? '']
  const names = () =>
    courseStore.getState().plan?.parts.map(({ piece }) => piece.name)
  // Songs are dealt at random.
  const seen = { before: 0, after: 0 }
  for (let i = 0; i < 60; i++) {
    write(key, mine)
    if (names()?.includes('Mine')) seen.before++
    write(key, without)
    if (names()?.includes('Mine')) seen.after++
  }
  vi.unstubAllGlobals()
  expect(seen.before).toBeGreaterThan(0)
  expect(seen.after).toBe(0)
})
