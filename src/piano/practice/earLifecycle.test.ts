import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChordTypeId } from '../theory'
import {
  byEar,
  EAR_BASS_MS,
  EAR_MAX_REPEATS,
  EAR_REPEAT_MS,
  EAR_SETTLE_MS,
  type EarSound,
} from './ear'
import { EarLifecycle } from './earLifecycle'
import type { MixUp } from './earSounds'
import { createPrompt } from './prompts'
import { DEFAULT_PRACTICE_SETTINGS } from './settings'

const STALL = DEFAULT_PRACTICE_SETTINGS.judgmentDelayMs
const ADVANCE = DEFAULT_PRACTICE_SETTINGS.autoAdvanceMs

const heard = (typeId: ChordTypeId) =>
  byEar(createPrompt({ root: 0, typeId, voicingId: 'any' }))

const MAJ7 = [48, 52, 55, 59]
const DOM7 = [48, 52, 55, 58]

function setup() {
  const sounds: (EarSound | null)[] = []
  const mixUps: MixUp[] = []
  let advances = 0
  const machine = new EarLifecycle({
    settings: () => DEFAULT_PRACTICE_SETTINGS,
    now: () => Date.now(),
    onState: () => {},
    onAdvance: () => advances++,
    onSound: (sound) => sounds.push(sound),
    onMixUp: (mixUp) => mixUps.push(mixUp),
  })
  let held = new Set<number>()
  // One key at a time, as MIDI delivers them.
  const press = (...notes: number[]) => {
    for (const note of notes) {
      held = new Set([...held, note])
      machine.heldChange(held)
    }
  }
  const releaseAll = () => {
    held = new Set()
    machine.heldChange(held)
  }
  const wrong = () => {
    press(...DOM7)
    vi.advanceTimersByTime(STALL)
    releaseAll()
  }
  return {
    machine,
    sounds,
    mixUps,
    advances: () => advances,
    press,
    releaseAll,
    wrong,
  }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('hearing the chord (§6.7)', () => {
  it('plays the bass, then the chord, as the prompt opens', () => {
    const { machine, sounds } = setup()
    machine.promptShown(heard('maj7'))
    expect(machine.state.phase).toBe('armed')
    expect(sounds).toEqual([{ notes: MAJ7, bassFirst: true }])
  })

  it('waits for the last chord’s keys to come up', () => {
    const { machine, sounds, press, releaseAll } = setup()
    press(60)
    machine.promptShown(heard('maj7'))
    expect(machine.state.phase).toBe('awaiting-release')
    expect(sounds).toEqual([])
    vi.advanceTimersByTime(3_000)
    releaseAll()
    expect(sounds).toHaveLength(1)
    vi.advanceTimersByTime(EAR_BASS_MS + 900)
    press(...MAJ7)
    vi.advanceTimersByTime(EAR_SETTLE_MS)
    expect(machine.state.reactionMs).toBe(900)
  })

  it('plays again after a silence, but not to an empty room for ever', () => {
    const { machine, sounds, press, releaseAll } = setup()
    machine.promptShown(heard('maj7'))
    vi.advanceTimersByTime(EAR_BASS_MS + EAR_REPEAT_MS - 1)
    expect(sounds).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(sounds).toHaveLength(2)
    vi.advanceTimersByTime(10 * 60_000)
    expect(sounds).toHaveLength(1 + EAR_MAX_REPEATS)
    // Any key wakes it.
    press(48)
    releaseAll()
    vi.advanceTimersByTime(EAR_REPEAT_MS)
    expect(sounds).toHaveLength(2 + EAR_MAX_REPEATS)
  })

  it('stays quiet while keys are down', () => {
    const { machine, sounds, press } = setup()
    machine.promptShown(heard('maj7'))
    press(48, 52)
    vi.advanceTimersByTime(60_000)
    expect(sounds).toHaveLength(1)
  })

  it('is cut off by stopping, with nothing left to fire', () => {
    const { machine, sounds, advances } = setup()
    machine.promptShown(heard('maj7'))
    machine.stop()
    expect(sounds.at(-1)).toBeNull()
    vi.advanceTimersByTime(60_000)
    expect(sounds).toHaveLength(2)
    expect(advances()).toBe(0)
  })
})

describe('a right answer (§6.7)', () => {
  it('is timed from the chord, not the bass', () => {
    const { machine, press, advances } = setup()
    machine.promptShown(heard('maj7'))
    vi.advanceTimersByTime(EAR_BASS_MS + 1_200)
    press(...MAJ7)
    expect(machine.state.phase).toBe('armed')
    vi.advanceTimersByTime(EAR_SETTLE_MS)
    expect(machine.state).toMatchObject({
      phase: 'advancing',
      reactionMs: 1_200,
      missCount: 0,
    })
    vi.advanceTimersByTime(ADVANCE)
    expect(advances()).toBe(1)
  })

  it('takes no time when it comes before the chord does', () => {
    const { machine, press } = setup()
    machine.promptShown(heard('maj7'))
    vi.advanceTimersByTime(200)
    press(...MAJ7)
    vi.advanceTimersByTime(EAR_SETTLE_MS)
    expect(machine.state.reactionMs).toBe(0)
  })

  it('counts a chord let go at once', () => {
    const { machine, press, releaseAll } = setup()
    machine.promptShown(heard('maj7'))
    vi.advanceTimersByTime(1_000)
    press(...MAJ7)
    releaseAll()
    expect(machine.state.phase).toBe('advancing')
  })

  it('is not what a bigger chord passes through', () => {
    const { machine, press } = setup()
    machine.promptShown(heard('maj'))
    press(...DOM7) // C E G on the way to B♭
    vi.advanceTimersByTime(STALL)
    expect(machine.state).toMatchObject({
      phase: 'missed',
      hint: { kind: 'played', name: 'C dom7' },
    })
  })
})

describe('a wrong answer (§6.7)', () => {
  it('is judged once a whole chord is held still, not on its first key', () => {
    const { machine, press } = setup()
    machine.promptShown(heard('maj7'))
    press(48, 51) // a foreign key
    vi.advanceTimersByTime(10_000)
    expect(machine.state).toMatchObject({ phase: 'armed', missCount: 0 })
    press(55, 58)
    vi.advanceTimersByTime(STALL - 1)
    expect(machine.state.missCount).toBe(0)
    vi.advanceTimersByTime(1)
    expect(machine.state).toMatchObject({
      phase: 'missed',
      missCount: 1,
      hint: { kind: 'played', name: 'C min7' },
    })
  })

  it('lets go of half a chord without a miss', () => {
    const { machine, press, releaseAll } = setup()
    machine.promptShown(heard('maj7'))
    press(48, 51)
    releaseAll()
    expect(machine.state).toMatchObject({ phase: 'armed', missCount: 0 })
  })

  it('brings the hidden chord back without its bass, once the keys are up', () => {
    const { machine, sounds, press, releaseAll } = setup()
    machine.promptShown(heard('maj7'))
    press(...DOM7)
    vi.advanceTimersByTime(STALL)
    expect(sounds).toHaveLength(1)
    releaseAll()
    expect(sounds.at(-1)).toEqual({ notes: MAJ7, bassFirst: false })
    expect(machine.state.phase).toBe('armed')
  })

  it('shows the answer on the second, and still wants it played', () => {
    const { machine, press, wrong, advances } = setup()
    machine.promptShown(heard('maj7'))
    wrong()
    expect(machine.state.hint).toMatchObject({ kind: 'played' })
    wrong()
    expect(machine.state.hint).toMatchObject({ kind: 'reveal', notes: MAJ7 })
    expect(advances()).toBe(0)
    press(...MAJ7)
    vi.advanceTimersByTime(EAR_SETTLE_MS)
    expect(machine.state).toMatchObject({ phase: 'advancing', missCount: 2 })
  })
})

describe('mix-ups (§7.4)', () => {
  it('are told until the name is on screen', () => {
    const { machine, mixUps, wrong } = setup()
    machine.promptShown(heard('maj7'))
    wrong()
    wrong()
    wrong()
    const kind = (typeId: ChordTypeId) => ({ typeId, inversion: 0 })
    const mixUp = { hidden: kind('maj7'), played: kind('dom7') }
    expect(mixUps).toEqual([mixUp, mixUp])
  })
})
