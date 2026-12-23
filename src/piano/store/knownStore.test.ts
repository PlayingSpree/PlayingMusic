import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_PRACTICE_SETTINGS,
  InMemoryComboStats,
  KNOWN_WITHIN_MS,
  poolChordKey,
  SHOW_ROUND_MS,
  type PracticeSettings,
  type Prompt,
} from '../practice'
import {
  InMemoryBestStreak,
  InMemoryDailyActivity,
  InMemoryPresetProgress,
} from '../storage'
import { seededRng } from '../practice/reading/page'
import { createPracticeStore } from './practiceStore'
import { createKnownStore, KNOWN_ADVANCE_MS } from './knownStore'

const SEED = 1

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

function setup(
  presetId = 'major-triads',
  side: 'chords' | 'scales' = 'chords',
  picked: Partial<PracticeSettings> = {},
) {
  const progress = new InMemoryPresetProgress()
  const stats = new InMemoryComboStats()
  const record = vi.spyOn(stats, 'record')
  const activity = new InMemoryDailyActivity()
  const settings: PracticeSettings = {
    ...DEFAULT_PRACTICE_SETTINGS,
    ...picked,
  }
  const practice = createPracticeStore({
    progress,
    stats,
    activity,
    bestStreak: new InMemoryBestStreak(),
    memory: {
      load: () => ({ side, presetId, scalePresetId: presetId }),
      save: () => {},
    },
    settings: () => settings,
    goalMinutes: () => 10,
    rng: seededRng(SEED), // the same chords come up on every run
  })
  const known = createKnownStore({
    pool: () => practice.getState().activePool(),
    save: (r) => practice.getState().saveProgress(r),
    side: () => practice.getState().side,
    settings: () => settings,
  })
  const hold = (notes: readonly number[]) => {
    const held = new Set(notes)
    practice.getState().onHeldChange(held)
    known.getState().onHeldChange(held)
  }
  const session = () => {
    const { session: live } = known.getState()
    if (live === null) throw new Error('not showing')
    return live
  }
  const prompt = (): Prompt => {
    const { prompt: up } = session()
    if (up === null) throw new Error('nothing asked')
    return up
  }
  const keyUp = () => {
    const up = prompt()
    return up.kind === 'chord'
      ? poolChordKey({
          root: up.chord.root,
          typeId: up.chord.type.id,
          voicingId: up.voicing.id,
        })
      : `s:${up.scale.root}:${up.scale.type.id}`
  }
  const start = () => {
    known.getState().start()
    hold([60])
    hold([])
  }
  // Plays what is up, right or wrong, and lets the next one come.
  const play = (right: boolean) => {
    if (right) hold(prompt().example)
    else hold([60, 61, 62])
    hold([])
    vi.advanceTimersByTime(KNOWN_ADVANCE_MS)
  }
  const playAll = (knows: (key: string) => boolean) => {
    for (let n = 0; n < 200 && session().phase !== 'done'; n++) {
      play(knows(keyUp()))
    }
  }
  return {
    practice,
    known,
    progress,
    record,
    activity,
    hold,
    session,
    prompt,
    keyUp,
    start,
    play,
    playAll,
    presetId,
  }
}

const labels = (chords: readonly { label: string }[]) =>
  chords.map((chord) => chord.label)

describe('Show what I know (§5.5)', () => {
  it('waits for a note, which is not an answer', () => {
    const t = setup()
    t.known.getState().start()
    expect(t.session().phase).toBe('ready')
    vi.advanceTimersByTime(60_000)
    expect(t.session().phase).toBe('ready')
    t.hold([60, 61])
    expect(t.session()).toMatchObject({ phase: 'asking', ask: 1, timed: false })
    t.hold([])
    expect(t.session().timed).toBe(true)
  })

  it('passes what is played right, and saves it at once', () => {
    const t = setup()
    t.start()
    t.hold(t.prompt().example)
    expect(t.session().phase).toBe('right')
    expect(t.progress.get(t.presetId)?.masteredIndices).toEqual([0])
    t.hold([])
    vi.advanceTimersByTime(KNOWN_ADVANCE_MS)
    expect(t.session()).toMatchObject({ phase: 'asking', ask: 2 })
  })

  it('lets a chord go when its time is up, and when it is wrong', () => {
    const t = setup()
    t.start()
    vi.advanceTimersByTime(KNOWN_WITHIN_MS - 1)
    expect(t.session().phase).toBe('asking')
    vi.advanceTimersByTime(1)
    expect(t.session().phase).toBe('later')
    // Too late now, and no answer to the next one either.
    t.hold(t.prompt().example)
    expect(t.session().known).toEqual([])
    vi.advanceTimersByTime(KNOWN_ADVANCE_MS)
    expect(t.session()).toMatchObject({ phase: 'asking', ask: 2, timed: false })
    t.hold([])
    t.hold([60, 61, 62])
    expect(t.session().phase).toBe('later')
  })

  it('finds what a player knows, scattered or not, and opens the next three', () => {
    const t = setup()
    t.start()
    const white = ['0', '2', '4', '5', '7', '9']
    t.playAll((key) => white.includes(key.split(':')[0] ?? ''))
    expect(labels(t.session().known)).toEqual(['C', 'F', 'G', 'D', 'E', 'A'])
    expect(t.session()).toMatchObject({
      phase: 'done',
      next: ['C♯', 'E♭', 'F♯'],
      more: false,
    })
    expect(t.practice.getState().progress).toMatchObject({
      unlocked: 9,
      passed: 6,
    })
    // Daily has them, and practice deals them with the new ones.
    expect(t.practice.getState().passedChordCount()).toBe(6)
    expect(t.practice.getState().activePool().inPlay).toHaveLength(9)
  })

  it('records no stats, and counts the minutes', () => {
    const t = setup()
    t.start()
    t.playAll((key) => key !== '4:maj')
    t.practice.getState().refreshGoal()
    expect(t.record).not.toHaveBeenCalled()
    const [day] = Object.values(t.activity.records())
    expect(day?.prompts ?? 0).toBe(0)
    expect(day?.activeMinutes).toBeGreaterThan(0)
  })

  it('leaves a player who knows none where they were, but for the offer', () => {
    const t = setup()
    t.start()
    t.playAll(() => false)
    expect(t.session()).toMatchObject({ phase: 'done', known: [], more: false })
    expect(t.progress.get(t.presetId)).toEqual({
      unlockedCount: 3,
      masteredIndices: [],
      setAsideIndices: [],
    })
  })

  it('takes chords back out, one or all, with what they opened', () => {
    const t = setup()
    t.start()
    t.playAll((key) => ['0:maj', '7:maj', '5:maj'].includes(key))
    const found = t.progress.get(t.presetId)
    expect(found).toMatchObject({ masteredIndices: [0], aheadIndices: [5, 7] })
    t.known.getState().toggle('0:maj')
    expect(t.progress.get(t.presetId)).toEqual({
      unlockedCount: 3,
      masteredIndices: [],
      setAsideIndices: [],
      aheadIndices: [5, 7],
    })
    t.known.getState().toggleAll()
    expect(t.progress.get(t.presetId)).toEqual({
      unlockedCount: 3,
      masteredIndices: [],
      setAsideIndices: [],
    })
    t.known.getState().toggleAll()
    expect(t.progress.get(t.presetId)).toEqual(found)
  })

  it('never undoes what another window did since', () => {
    const t = setup()
    t.start()
    t.playAll((key) => key === '0:maj')
    const theirs = {
      unlockedCount: 7,
      masteredIndices: [0, 1, 2, 3],
      setAsideIndices: [],
    }
    t.progress.set(t.presetId, theirs)
    t.practice.getState().adoptSaved()
    t.known.getState().toggleAll()
    expect(t.progress.get(t.presetId)).toEqual(theirs)
  })

  // Another window deleted the custom preset: this one falls back to its first.
  it('writes nothing onto another preset', () => {
    const t = setup('major-triads')
    t.start()
    t.play(true)
    t.play(true)
    t.practice.getState().setPreset('minor-triads')
    t.play(true)
    t.known.getState().finish()
    t.known.getState().toggle('0:maj')
    expect(t.progress.get('minor-triads')).toBeNull()
  })

  it('stops after two minutes and can go on', () => {
    const t = setup('triad-qualities')
    t.start()
    const endsAt = Date.now() + SHOW_ROUND_MS
    while (t.session().phase !== 'done') {
      vi.advanceTimersByTime(2000)
      t.play(true)
    }
    expect(Date.now() - endsAt).toBeLessThan(3000)
    const first = t.session().known.length
    expect(t.session().more).toBe(true)
    t.known.getState().go()
    t.hold([])
    t.play(true)
    t.known.getState().finish()
    expect(t.session().known).toHaveLength(first + 1)
  })

  it('ends on the result, or closes when nothing was asked', () => {
    const t = setup()
    t.known.getState().start()
    t.known.getState().finish()
    expect(t.known.getState().session).toBeNull()
    t.start()
    t.play(true)
    t.known.getState().finish()
    expect(t.session()).toMatchObject({ phase: 'done', more: true })
    const { ask } = t.session()
    vi.advanceTimersByTime(60_000)
    expect(t.session().ask).toBe(ask)
  })

  it('stops when the keyboard goes, not before the start', () => {
    const t = setup()
    t.known.getState().start()
    t.known.getState().interrupt()
    expect(t.session().phase).toBe('ready')
    t.hold([60])
    t.known.getState().interrupt()
    expect(t.session()).toMatchObject({ phase: 'done', more: true })
  })

  it('needs both inversions of a chord', () => {
    const t = setup('inversion-drills')
    t.start()
    t.play(true)
    expect(t.session().known).toEqual([])
    t.play(true)
    expect(t.session().known).toHaveLength(1)
  })

  const handUp = (t: ReturnType<typeof setup>) => t.prompt().hand

  it('asks for the hand picked, once a chord (§3.3)', () => {
    const t = setup('major-triads', 'chords', { chordHand: 'lh' })
    t.start()
    expect(handUp(t)).toBe('lh')
    t.play(true)
    expect(labels(t.session().known)).toEqual(['C'])
    expect(t.session().ask).toBe(2)
  })

  it('needs each hand where both are dealt, and lets go of one that lags', () => {
    const t = setup('major-triads', 'chords', { chordHand: 'both' })
    t.start()
    expect(handUp(t)).toBe('rh')
    t.play(true)
    expect(t.session().known).toEqual([])
    expect([t.keyUp(), handUp(t)]).toEqual(['0:maj', 'lh'])
    t.play(true)
    expect(labels(t.session().known)).toEqual(['C'])
    t.play(true) // F, the right hand
    t.play(false) // and not the left
    expect(t.keyUp()).not.toBe('5:maj')
    expect(t.progress.get(t.presetId)?.aheadIndices).toBeUndefined()
    // It comes back for the hand that missed.
    while (t.keyUp() !== '5:maj') t.play(true)
    expect(handUp(t)).toBe('lh')
    t.play(true)
    expect(labels(t.session().known)).toContain('F')
  })

  it.each(['daily', 'ear', 'smooth'] as const)(
    'has %s deal chords passed ahead, but for one set aside',
    (mode) => {
      const t = setup('major-minor-triads')
      const { getState } = t.practice
      const known = ['5:maj', '5:min', '7:maj', '7:min', '9:maj']
      const shown = getState().activePool().passKnown(known)
      getState().saveProgress(shown.progressRecord)
      // All of them ahead: the first three of the preset are not known.
      expect(t.progress.get(t.presetId)).toMatchObject({
        unlockedCount: 3,
        masteredIndices: [],
      })
      expect(getState().progress.passed).toBe(5)
      getState().setChordAside('9:maj')
      getState().setMode(mode)
      getState().setSessionLength({ unit: 'prompts', value: null })
      getState().start()
      getState().ready()
      const dealt = new Set<string>()
      for (let n = 0; n < 200; n++) {
        const { prompt } = getState()
        if (prompt?.kind !== 'chord') throw new Error('no chord')
        dealt.add(`${prompt.chord.root}:${prompt.chord.type.id}`)
        t.hold(prompt.example)
        t.hold([])
        vi.advanceTimersByTime(DEFAULT_PRACTICE_SETTINGS.autoAdvanceMs)
      }
      expect([...dealt].sort()).toEqual(['5:maj', '5:min', '7:maj', '7:min'])
    },
  )

  it('does not start where there is nothing to ask', () => {
    const t = setup()
    t.start()
    t.playAll(() => true)
    expect(t.session().known).toHaveLength(12)
    t.known.getState().close()
    t.known.getState().start()
    expect(t.known.getState().session).toBeNull()
  })
})

describe('Show what I know on scales (§5.5)', () => {
  const run = (t: ReturnType<typeof setup>, notes: readonly number[]) => {
    for (const note of notes) {
      t.hold([note])
      t.hold([])
    }
  }

  it('passes a scale played in time, with twice the time', () => {
    const t = setup('major-scales', 'scales')
    t.start()
    expect(t.session().withinMs).toBe(2 * KNOWN_WITHIN_MS)
    vi.advanceTimersByTime(2 * KNOWN_WITHIN_MS - 1)
    run(t, t.prompt().example)
    expect(labels(t.session().known)).toEqual(['C major'])
  })

  it('lets a late run finish, and does not count it', () => {
    const t = setup('major-scales', 'scales')
    t.start()
    const notes = t.prompt().example
    run(t, notes.slice(0, 4))
    vi.advanceTimersByTime(2 * KNOWN_WITHIN_MS + 100)
    expect(t.session().phase).toBe('asking')
    run(t, notes.slice(4))
    expect(t.session()).toMatchObject({ phase: 'later', known: [] })
  })

  it('waits out a run played on after a wrong note', () => {
    const t = setup('major-scales', 'scales')
    t.start()
    const wrong = t
      .prompt()
      .example.map((note, i) => (i === 2 ? note + 1 : note))
    for (const note of wrong) {
      run(t, [note])
      vi.advanceTimersByTime(200)
    }
    expect(t.session()).toMatchObject({ phase: 'later', ask: 1 })
    vi.advanceTimersByTime(KNOWN_ADVANCE_MS)
    expect(t.session()).toMatchObject({ phase: 'asking', ask: 2 })
    run(t, t.prompt().example)
    expect(t.session().known).toHaveLength(1)
  })

  it('lets go of a late run that stands still', () => {
    const t = setup('major-scales', 'scales')
    t.start()
    run(t, t.prompt().example.slice(0, 4))
    vi.advanceTimersByTime(2 * KNOWN_WITHIN_MS + 900)
    expect(t.session().phase).toBe('later')
  })
})
