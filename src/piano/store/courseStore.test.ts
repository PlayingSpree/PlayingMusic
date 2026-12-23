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
import { createCourseStore, type CourseSession } from './courseStore'

// How a player goes about each bar of the lesson, or of the chart.
type How = (bar: { index: number; part: Part }) => Part | 'bad'

// A sitting at a keyboard. The sound comes out `lag` ms after it is made, the
// player follows what is heard, and the screen draws at an uneven rate.
function setup({
  lag = 40,
  today = '2026-12-23',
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
  // Plays the chart but for some bars.
  const playChart = (skip: readonly number[] = []) => {
    const { sitting, beatsPerMinute } = session()
    hold()
    hold(30)
    const startAt = heard(perf) + lag + 150
    hold()
    const { meter } = getRhythm(sitting.rhythm)
    const countMs = msPerCount(meter, beatsPerMinute)
    layBars(getRhythm(sitting.rhythm), sitting.piece.bars).forEach((bar, i) => {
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
    for (let i = 0; i < 100_000 && phase() !== 'done'; i++) tick()
  }
  return {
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
    expect(plan?.lesson.id).toBe('half-beat-bounce')
    state().start()
    expect(session().sitting).toBe(plan)
  })

  it('is the same after a reload', () => {
    const { browser, state } = at('half-beat-bounce')
    state().watch('oom-pah')
    const again = setup({ browser })
    expect(again.state().record).toEqual(state().record)
    expect(again.state().plan?.lesson.id).toBe('half-beat-bounce')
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
      expect(session().beatsPerMinute).toBe(76)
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
    state().playNow()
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
    expect(session().sitting.rhythm).toBe('oom-pah-2')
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
      .sitting.piece.bars.flat()
      .map(({ root }) => root.pc)
    expect(roots.some((pc) => [2, 4, 9, 10].includes(pc))).toBe(true)
  })
})

describe('playing a progression', () => {
  const ready = (options?: Parameters<typeof setup>[0]) => {
    const course = at('straight-beat', options)
    course.state().start()
    course.state().playNow()
    return course
  }

  it('counts in on a key, once the hands have been up', () => {
    const { state, phase, hold, session, sounds, tick } = at('straight-beat')
    state().start()
    hold(60)
    state().playNow()
    hold(60, 64)
    expect(phase()).toBe('ready')
    hold()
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
    // It is the player's alone: the app only clicks.
    expect(sounds.every(({ kind }) => kind === 'click')).toBe(true)
    expect(sounds).toHaveLength(17 * 4)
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
      state().start()
      state().playNow()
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

  it('counts another version for nothing but its tempo', () => {
    const id: RhythmId = 'straight-beat-held'
    const { saved, state, playChart } = at('straight-beat')
    saved.setTempo(id, 90)
    state().practice('straight-beat', id)
    state().playNow()
    playChart()
    expect(state().record.solidDays).toEqual({})
  })

  it('deals another progression the next time', () => {
    const { state, playChart, session } = ready()
    const { id } = session().sitting.piece
    playChart()
    state().end()
    expect(state().plan?.piece.id).not.toBe(id)
  })
})
