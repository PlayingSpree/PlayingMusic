import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CROSSFADE_MS,
  DEFAULT_SESSION_OPTIONS,
  DEFAULT_SETTINGS,
  emptyStatsMap,
  KEY_CUE_DELAY_MS,
  localDateKey,
  RIGHT_FEEDBACK_MS,
  SETTLE_MS,
  SPEED_LIMIT_MS,
  type Cue,
  type PresetProgress,
  type SessionOptions,
  type Settings,
} from '../practice'

import {
  degreeAt,
  getPreset,
  type Degree,
  type BuiltInPresetId,
} from '../theory'
import { fakeBrowser } from '../../shared/testing'
import { createPracticeStore } from './practiceStore'
import { memoryStorage, recordingSound } from './testing'

// A seeded generator, so deals vary but runs repeat.
function seeded(seed = 1): () => number {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

function allPassed(id: BuiltInPresetId): PresetProgress {
  const { order } = getPreset(id)
  return {
    unlockedCount: order.length,
    passed: [...order],
    melodyOutcomes: [],
  }
}

// The key cue off, so a session settles in the plain SETTLE_MS; its own
// tests turn it on.
const NO_KEY_CUE: Settings = { ...DEFAULT_SETTINGS, keyCue: false }

function setup(
  progress?: PresetProgress,
  settings = NO_KEY_CUE,
  storage = memoryStorage(),
) {
  if (progress) {
    storage.update((state) => ({
      ...state,
      presetProgress: { major: progress },
    }))
  }
  const sound = recordingSound()
  const store = createPracticeStore({
    storage,
    sound,
    settings: () => settings,
    rng: seeded(),
  })
  const start = (options: Partial<SessionOptions> = {}) =>
    store.getState().start('major', { ...DEFAULT_SESSION_OPTIONS, ...options })
  const phase = () => store.getState().session?.phase
  const prompt = () => {
    const current = phase()
    if (current?.kind !== 'answering') throw new Error('no prompt is open')
    return current.prompt
  }
  const answerRight = () => store.getState().tap(degreeAt(prompt()[0]!))
  const answerWrong = () =>
    store.getState().tap(degreeAt(prompt()[0]! + 1) as Degree)
  const callsOf = (method: string) =>
    sound.calls.filter(([name]) => name === method)
  return {
    storage,
    sound,
    store,
    start,
    phase,
    prompt,
    answerRight,
    answerWrong,
    callsOf,
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 4, 12))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('practiceStore', () => {
  it('starts the drone, settles, then plays the first prompt', () => {
    const t = setup()
    t.start()
    expect(t.callsOf('startDrone')).toHaveLength(1)
    expect(t.phase()?.kind).toBe('settling')
    expect(t.callsOf('play')).toHaveLength(0)

    vi.advanceTimersByTime(SETTLE_MS)
    expect(t.phase()?.kind).toBe('answering')
    const [, tonicMidi, cue] = t.callsOf('play')[0]!
    const [, droneMidi] = t.callsOf('startDrone')[0]!
    expect(tonicMidi).toBe(droneMidi)
    expect(cue).toMatchObject({ notes: [{ position: t.prompt()[0] }] })
  })

  it('remembers the options it was started with, across reloads', () => {
    const t = setup()
    t.start({ tempo: 'fast' })
    expect(t.store.getState().lastOptions.tempo).toBe('fast')
    expect(t.storage.state.lastOptions.tempo).toBe('fast')

    const reloaded = createPracticeStore({
      storage: t.storage,
      sound: recordingSound(),
      settings: () => DEFAULT_SETTINGS,
    })
    expect(reloaded.getState().lastOptions.tempo).toBe('fast')
  })

  it('saves the chosen mode at once, across reloads', () => {
    const t = setup()
    t.store.getState().chooseMode('speed')
    expect(t.store.getState().lastOptions.mode).toBe('speed')

    const reloaded = createPracticeStore({
      storage: t.storage,
      sound: recordingSound(),
      settings: () => DEFAULT_SETTINGS,
    })
    expect(reloaded.getState().lastOptions.mode).toBe('speed')
  })

  it('a right answer is persisted, then the next prompt follows', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(SETTLE_MS)
    const played = degreeAt(t.prompt()[0]!)
    t.answerRight()

    expect(t.phase()?.kind).toBe('feedback')
    const stored = t.storage.state.presetStats.major?.[played]
    expect(stored?.outcomes).toEqual([true])
    expect(t.store.getState().records.presetStats.major?.[played]).toEqual(
      stored,
    )

    vi.advanceTimersByTime(RIGHT_FEEDBACK_MS)
    expect(t.phase()?.kind).toBe('answering')
    expect(t.callsOf('play')).toHaveLength(3) // prompt, (silent) right, prompt
  })

  it('starts sessions with the feedback notes setting', () => {
    const settings: Settings = { ...NO_KEY_CUE, feedbackSound: 'all' }
    const t = setup(undefined, settings)
    t.start()
    vi.advanceTimersByTime(SETTLE_MS)
    const played = t.prompt()[0]
    t.answerRight()
    const [, , cue] = t.callsOf('play')[1]!
    expect((cue as Cue).notes[0]?.position).toBe(played)
  })

  it('a wrong answer plays the feedback cue and logs the confusion', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(SETTLE_MS)
    t.answerWrong()
    expect(t.storage.state.confusions).toHaveLength(1)
    const [, , cue] = t.callsOf('play').at(-1)!
    const { notes, lengthMs } = cue as { notes: unknown[]; lengthMs: number }
    expect(notes.length).toBeGreaterThanOrEqual(2)
    expect(t.callsOf('silence').length).toBeGreaterThan(0)

    vi.advanceTimersByTime(lengthMs - 1)
    expect(t.phase()?.kind).toBe('feedback')
    vi.advanceTimersByTime(1)
    expect(t.phase()?.kind).toBe('answering')
  })

  it('lights each feedback note’s key while it sounds', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(SETTLE_MS)
    const sounding = () => t.store.getState().sounding
    expect(sounding()).toBeNull() // a prompt gives nothing away
    t.answerWrong()
    const [, , cue] = t.callsOf('play').at(-1)!
    const { notes } = cue as Cue

    let elapsed = 0
    for (const note of notes) {
      vi.advanceTimersByTime(note.atMs - elapsed)
      expect(sounding()).toBe(degreeAt(note.position))
      elapsed = note.atMs
    }
    const last = notes.at(-1)!
    vi.advanceTimersByTime(last.durationMs)
    expect(sounding()).toBeNull()
  })

  it('lights each Melody feedback note’s slot while it sounds', () => {
    const t = setup(allPassed('major'))
    t.start({ mode: 'melody', melodyLength: 2 })
    vi.advanceTimersByTime(SETTLE_MS)
    const soundingSlot = () => t.store.getState().soundingSlot
    for (const position of t.prompt()) {
      t.store.getState().tap(degreeAt(position + 1) as Degree)
    }
    expect(soundingSlot()).toBeNull()
    const [, , cue] = t.callsOf('play').at(-1)!
    const { notes } = cue as Cue

    let elapsed = 0
    for (const note of notes) {
      vi.advanceTimersByTime(note.atMs - elapsed)
      expect(soundingSlot()).toEqual(note.slot)
      elapsed = note.atMs
    }
    expect(notes.map((note) => note.slot?.take)).toEqual([
      'tapped',
      'tapped',
      'played',
      'played',
    ])
    vi.advanceTimersByTime(notes.at(-1)!.durationMs)
    expect(soundingSlot()).toBeNull()
  })

  it('lights the key cue’s keys, and keeps them lit through a stray tap', () => {
    const t = setup(undefined, DEFAULT_SETTINGS)
    t.start()
    expect(t.callsOf('play')).toHaveLength(0)
    vi.advanceTimersByTime(KEY_CUE_DELAY_MS)
    const [, , cue] = t.callsOf('play')[0]!
    const { notes, lengthMs } = cue as Cue
    const sounding = () => t.store.getState().sounding
    // Checked just after each note starts: a timer set from inside another
    // fires a tick later under fake timers.
    vi.advanceTimersByTime(notes[0]!.atMs + 1)
    expect(sounding()).toBe(0)
    vi.advanceTimersByTime(notes[1]!.atMs - notes[0]!.atMs)
    expect(sounding()).toBe(7)
    t.store.getState().tap(3)
    expect(sounding()).toBe(7)
    vi.advanceTimersByTime(lengthMs - notes[1]!.atMs)
    expect(t.phase()?.kind).toBe('answering')
    expect(sounding()).toBeNull()
  })

  it('goes dark when the session is quit mid-feedback', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(SETTLE_MS)
    t.answerWrong()
    vi.advanceTimersByTime(0)
    expect(t.store.getState().sounding).not.toBeNull()
    t.store.getState().end()
    expect(t.store.getState().sounding).toBeNull()
    vi.runAllTimers()
    expect(t.store.getState().sounding).toBeNull()
  })

  it('taps outside an open prompt are ignored', () => {
    const t = setup()
    t.start()
    t.store.getState().tap(0)
    expect(t.phase()?.kind).toBe('settling')
    expect(t.storage.state.confusions).toHaveLength(0)
  })

  it('ends at the length, stops the drone and leaves no callbacks', () => {
    const t = setup()
    t.start({ length: { kind: 'prompts', count: 10 } })
    vi.advanceTimersByTime(SETTLE_MS)
    for (let i = 0; i < 10; i++) {
      t.answerRight()
      vi.advanceTimersByTime(RIGHT_FEEDBACK_MS)
    }
    expect(t.phase()?.kind).toBe('done')
    expect(t.store.getState().session?.answers).toHaveLength(10)
    expect(t.callsOf('stopDrone')).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('runs Daily for what is left of today’s goal, and remembers Daily', () => {
    const storage = memoryStorage()
    const date = localDateKey(new Date())
    const store = createPracticeStore({
      storage,
      sound: recordingSound(),
      settings: () => NO_KEY_CUE,
      goalMinutes: () => 10,
      // Minutes from anywhere in the app, not only this side's.
      days: () => ({ [date]: { date, activeMinutes: 4 } }),
    })
    store.getState().start('major', {
      ...DEFAULT_SESSION_OPTIONS,
      length: { kind: 'daily' },
    })
    expect(store.getState().session?.setup.length).toEqual({
      kind: 'minutes',
      minutes: 6,
    })
    expect(storage.state.lastOptions.length).toEqual({ kind: 'daily' })
  })

  it('changes the tonic every X answers: retune, settle, then go on', () => {
    const t = setup()
    t.start({ tonicChangeEvery: 10, length: { kind: 'prompts', count: 20 } })
    vi.advanceTimersByTime(SETTLE_MS)
    for (let i = 0; i < 10; i++) {
      t.answerRight()
      vi.advanceTimersByTime(RIGHT_FEEDBACK_MS)
    }
    expect(t.phase()?.kind).toBe('settling')
    const [, newMidi, fadeMs] = t.callsOf('retuneDrone')[0]!
    expect(fadeMs).toBe(CROSSFADE_MS)
    expect(newMidi).not.toBe(t.callsOf('startDrone')[0]![1])

    vi.advanceTimersByTime(CROSSFADE_MS + SETTLE_MS)
    expect(t.phase()?.kind).toBe('answering')
    expect(t.callsOf('play').at(-1)![1]).toBe(newMidi)
  })

  it('pauses mid-feedback: silent, dark, and nothing fires until Resume', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(SETTLE_MS)
    t.answerWrong()
    vi.advanceTimersByTime(0)
    t.store.getState().pause()
    expect(t.phase()?.kind).toBe('paused')
    expect(t.callsOf('stopDrone')).toHaveLength(1)
    expect(t.store.getState().sounding).toBeNull()
    expect(vi.getTimerCount()).toBe(0)

    t.store.getState().resume()
    expect(t.callsOf('startDrone')).toHaveLength(2)
    expect(t.phase()?.kind).toBe('settling')
    vi.advanceTimersByTime(SETTLE_MS)
    expect(t.phase()?.kind).toBe('answering')
    expect(t.store.getState().session?.answers).toHaveLength(1)
  })

  it('holds a Speed prompt through a pause and replays it on Resume', () => {
    const t = setup(allPassed('major'))
    t.start({ mode: 'speed' })
    vi.advanceTimersByTime(SETTLE_MS)
    const held = t.prompt()
    t.store.getState().pause()
    vi.advanceTimersByTime(60_000)
    expect(t.store.getState().session?.answers).toHaveLength(0)

    t.store.getState().resume()
    vi.advanceTimersByTime(SETTLE_MS)
    expect(t.prompt()).toEqual(held)
    expect(t.callsOf('play').at(-1)![2]).toMatchObject({
      notes: [{ position: held[0] }],
    })
    vi.advanceTimersByTime(SPEED_LIMIT_MS)
    expect(t.store.getState().session?.answers[0]?.correct).toBe(false)
  })

  it('ignores a pause with no session running', () => {
    const t = setup()
    t.store.getState().pause()
    expect(t.store.getState().session).toBeNull()
    expect(t.sound.calls).toEqual([])
  })

  it('a Speed prompt left unanswered times out as a miss', () => {
    const t = setup(allPassed('major'))
    t.start({ mode: 'speed' })
    vi.advanceTimersByTime(SETTLE_MS)
    const played = degreeAt(t.prompt()[0]!)
    vi.advanceTimersByTime(SPEED_LIMIT_MS)

    const answer = t.store.getState().session?.answers[0]
    expect(answer).toMatchObject({ correct: false, tapped: [], timeMs: null })
    expect(t.storage.state.presetStats.major?.[played]?.speedTimesMs).toEqual([
      SPEED_LIMIT_MS,
    ])
  })

  it('a Speed timeout set for an answered prompt does nothing', () => {
    const t = setup(allPassed('major'))
    t.start({ mode: 'speed' })
    vi.advanceTimersByTime(SETTLE_MS)
    t.answerRight()
    vi.advanceTimersByTime(SPEED_LIMIT_MS)
    expect(t.store.getState().session?.answers).toHaveLength(1)
  })

  it('Melody fills slots, undoes, and grades on the last one', () => {
    const t = setup(allPassed('major'))
    t.start({ mode: 'melody', melodyLength: 3 })
    vi.advanceTimersByTime(SETTLE_MS)
    const melody = t.prompt().map(degreeAt)
    const { tap, undo } = t.store.getState()

    tap(melody[0]!)
    tap(((melody[1]! + 1) % 12) as Degree)
    undo()
    tap(melody[1]!)
    expect(t.phase()?.kind).toBe('answering')
    tap(melody[2]!)

    expect(t.phase()?.kind).toBe('feedback')
    const answer = t.store.getState().session?.answers[0]
    expect(answer).toMatchObject({ correct: true, tapped: melody })
    expect(t.storage.state.presetProgress.major?.melodyOutcomes).toEqual([true])
  })

  it('replay plays the open prompt again', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(SETTLE_MS)
    const before = t.callsOf('play').length
    t.store.getState().replay()
    expect(t.callsOf('play')).toHaveLength(before + 1)
    expect(t.callsOf('play').at(-1)).toEqual(t.callsOf('play').at(-2))
  })

  it('adds active time between taps to today', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(SETTLE_MS)
    vi.advanceTimersByTime(1000)
    t.answerRight() // 3 s after the Start tap
    vi.advanceTimersByTime(RIGHT_FEEDBACK_MS + 2000)
    t.answerRight() // 3 s after the last

    const today = t.storage.state.dailyRecords[localDateKey(new Date())]
    expect(today?.activeMinutes).toBeCloseTo(6000 / 60_000)
    expect(t.store.getState().records.dailyRecords).toEqual(
      t.storage.state.dailyRecords,
    )
  })

  it('adds each session to the preset’s all-time totals in its mode', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(SETTLE_MS + 1000)
    t.answerRight() // 3 s after the Start tap
    vi.advanceTimersByTime(RIGHT_FEEDBACK_MS + 2000)
    t.answerWrong() // 3 s after the last
    t.store.getState().close()

    t.start()
    vi.advanceTimersByTime(SETTLE_MS)
    t.answerRight() // 2 s after the Start tap
    t.store.getState().close()

    const notes = { sessions: 2, answered: 3, correct: 2, activeMs: 8000 }
    expect(t.storage.state.totals).toEqual({ major: { notes } })
    expect(t.store.getState().records.totals).toEqual(t.storage.state.totals)
  })

  it('adds each session to today’s tally for its preset and mode', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(SETTLE_MS + 1000)
    t.answerRight()
    vi.advanceTimersByTime(RIGHT_FEEDBACK_MS + 2000)
    t.answerWrong()
    t.store.getState().close()

    const today = t.storage.state.dailyRecords[localDateKey(new Date())]
    const notes = today?.tallies?.major?.notes
    expect(notes).toMatchObject({ answered: 2, correct: 1, rightTimed: 1 })
    expect(notes?.activeMs).toBe(t.storage.state.totals.major?.notes?.activeMs)
    expect(notes?.rightTimeMs).toBeGreaterThan(0)
    // The minutes and the tally share the day's record.
    expect(today?.activeMinutes).toBeCloseTo((notes?.activeMs ?? 0) / 60_000)
  })

  it('a session quit before its first answer adds only its time', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(SETTLE_MS)
    t.store.getState().replay() // a tap: 2 s of active time
    t.store.getState().close()

    expect(t.storage.state.totals.major?.notes).toEqual({
      sessions: 0,
      answered: 0,
      correct: 0,
      activeMs: 2000,
    })
  })

  it('quitting keeps the answers for the Report; closing clears it', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(SETTLE_MS)
    t.answerRight()
    t.store.getState().end()

    expect(t.phase()?.kind).toBe('done')
    expect(t.store.getState().session?.answers).toHaveLength(1)
    expect(t.callsOf('stopDrone')).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)

    t.store.getState().close()
    expect(t.store.getState().session).toBeNull()
    expect(t.callsOf('stopDrone')).toHaveLength(1)
  })

  it('closing a running session stops it and cancels its callbacks', () => {
    const t = setup()
    t.start()
    t.store.getState().close()
    expect(t.store.getState().session).toBeNull()
    expect(t.callsOf('stopDrone')).toHaveLength(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('a new session reads the records the last one left', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(SETTLE_MS)
    const played = degreeAt(t.prompt()[0]!)
    t.answerRight()
    t.store.getState().close()

    t.start()
    const practice = t.store.getState().session?.practice
    expect(practice?.degreeStats[played]?.outcomes).toEqual([true])
  })

  it('runs Mix-ups on the confused degrees, keeping stats but no progress', () => {
    const t = setup()
    const startMixups = () =>
      t.store.getState().start('mixups', DEFAULT_SESSION_OPTIONS)
    startMixups()
    expect(t.store.getState().session).toBeNull()

    // 3 for 4 in Major, ♭3 for 3 in Chromatic.
    t.storage.update((state) => ({
      ...state,
      confusions: [
        { preset: 'major', played: 4, tapped: 5 },
        { preset: 'chromatic', played: 3, tapped: 4 },
      ],
    }))
    const reloaded = createPracticeStore({
      storage: t.storage,
      sound: recordingSound(),
      settings: () => NO_KEY_CUE,
      rng: seeded(),
    })
    reloaded.getState().start('mixups', DEFAULT_SESSION_OPTIONS)
    const session = () => reloaded.getState().session
    expect(session()?.setup.preset.order).toEqual([3, 4, 5])
    const dealt = new Set<Degree>()
    // Enough right answers that a built-in preset would pass a degree.
    for (let i = 0; i < 20; i++) {
      vi.advanceTimersByTime(SETTLE_MS + 5_000)
      const phase = session()?.phase
      if (phase?.kind !== 'answering') continue
      const played = degreeAt(phase.prompt[0]!)
      dealt.add(played)
      reloaded.getState().tap(played)
    }
    expect([...dealt].sort()).toEqual([3, 4, 5])
    expect(session()?.newlyPassed).toEqual([])
    expect(t.storage.state.presetStats.mixups).toBeDefined()
    expect(t.storage.state.presetProgress).toEqual({})
  })

  it('resets one preset to fresh, stats and confusions too, leaving the others', () => {
    const t = setup(allPassed('major'))
    const totals = { sessions: 2, answered: 40, correct: 35, activeMs: 300_000 }
    const minorStats = {
      ...emptyStatsMap(),
      3: { outcomes: [true], speedTimesMs: [] },
    }
    t.storage.update((state) => ({
      ...state,
      presetProgress: { ...state.presetProgress, minor: allPassed('minor') },
      presetStats: { major: emptyStatsMap(), minor: minorStats },
      confusions: [
        { preset: 'major', played: 4, tapped: 5 },
        { preset: 'minor', played: 3, tapped: 5 },
      ],
      totals: { major: { notes: totals } },
    }))

    t.store.getState().resetPreset('major')
    const { records } = t.store.getState()
    expect(records.presetProgress.major).toBeUndefined()
    expect(records.presetProgress.minor).toEqual(allPassed('minor'))
    expect(records.presetStats).toEqual({ minor: minorStats })
    expect(records.confusions).toEqual([
      { preset: 'minor', played: 3, tapped: 5 },
    ])
    expect(t.storage.state).toMatchObject({
      presetStats: { minor: minorStats },
      confusions: [{ preset: 'minor', played: 3, tapped: 5 }],
    })
    expect(t.storage.state.presetProgress.major).toBeUndefined()
    // The totals count practice that happened, so they stay.
    expect(records.totals).toEqual({ major: { notes: totals } })
  })
})

describe('two windows (DESIGN.md §4)', () => {
  const open = () => {
    const browser = fakeBrowser()
    const window = () => setup(undefined, NO_KEY_CUE, memoryStorage(browser))
    return { one: window(), two: window() }
  }

  it('keeps what both practiced, in the same preset at once', () => {
    const { one, two } = open()
    one.start()
    two.start()
    vi.advanceTimersByTime(SETTLE_MS)
    one.answerWrong()
    two.answerWrong()
    const { totals, presetStats, confusions, dailyRecords } = two.storage.state
    expect(one.storage.state).toEqual(two.storage.state)
    expect(totals.major?.notes).toMatchObject({ sessions: 2, answered: 2 })
    expect(confusions).toHaveLength(2)
    const outcomes = Object.values(presetStats.major ?? {}).flatMap(
      (stats) => stats.outcomes,
    )
    expect(outcomes).toEqual([false, false])
    const [day] = Object.values(dailyRecords)
    expect(day?.activeMinutes).toBeCloseTo((2 * SETTLE_MS) / 60_000)
  })

  it('shows the other window’s records', () => {
    const { one, two } = open()
    one.start()
    vi.advanceTimersByTime(SETTLE_MS)
    one.answerWrong()
    expect(two.store.getState().records.confusions).toHaveLength(1)
  })

  it('survives the other window resetting the preset mid-Speed', () => {
    const browser = fakeBrowser()
    const one = setup(allPassed('major'), NO_KEY_CUE, memoryStorage(browser))
    const two = setup(undefined, NO_KEY_CUE, memoryStorage(browser))
    one.start({ mode: 'speed' })
    vi.advanceTimersByTime(SETTLE_MS)
    two.store.getState().resetPreset('major')
    one.answerRight()
    vi.advanceTimersByTime(RIGHT_FEEDBACK_MS)
    expect(one.phase()?.kind).toBe('answering')
  })

  it('leaves the preset reset, and still counts the answers', () => {
    const browser = fakeBrowser()
    const one = setup(allPassed('major'), NO_KEY_CUE, memoryStorage(browser))
    const two = setup(undefined, NO_KEY_CUE, memoryStorage(browser))
    one.start({ mode: 'speed' })
    vi.advanceTimersByTime(SETTLE_MS)
    one.answerWrong()
    while (one.phase()?.kind === 'feedback') vi.advanceTimersByTime(100)
    two.store.getState().resetPreset('major')
    one.answerWrong()
    two.storage.refresh()
    const { presetProgress, presetStats, confusions, totals } =
      two.storage.state
    expect(presetProgress.major).toBeUndefined()
    expect(presetStats.major).toBeUndefined()
    expect(confusions).toEqual([])
    expect(totals.major?.speed?.answered).toBe(2)

    // The next session is on the records again.
    one.store.getState().close()
    one.start({ mode: 'notes' })
    vi.advanceTimersByTime(SETTLE_MS)
    one.answerRight()
    expect(one.storage.state.presetProgress.major).toBeDefined()
  })
})
