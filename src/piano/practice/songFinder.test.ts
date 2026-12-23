import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EAR_BASS_MS,
  EAR_MAX_REPEATS,
  EAR_REPEAT_MS,
  EAR_SETTLE_MS,
} from './ear'
import {
  hiddenSong,
  playedSong,
  type NumeralMixUp,
  type SongNote,
} from './hiddenSongs'
import { DEFAULT_PRACTICE_SETTINGS } from './settings'
import {
  FIND_BASS_HOLD_MS,
  FIND_REPLY_MS,
  SongFinder,
  type FindState,
} from './songFinder'

const STALL = DEFAULT_PRACTICE_SETTINGS.judgmentDelayMs
const ADVANCE = DEFAULT_PRACTICE_SETTINGS.autoAdvanceMs

// C F G C, then D minor sevenths and on.
const TRIADS = hiddenSong('I | IV | V | I', 'major', 0)
const SEVENTHS = hiddenSong('ii7 | V7 | Imaj7 | vi7', 'major', 0)
const INTRO = playedSong(TRIADS, true).lengthMs

const C = [48, 60, 64, 67]
const F = [60, 65, 69]
const G = [62, 67, 71]
const Dm = [62, 65, 69]

function setup(song = TRIADS, more = true) {
  const sounds: (readonly SongNote[] | null)[] = []
  const chords: string[] = []
  const mixUps: NumeralMixUp[] = []
  const songs: number[] = []
  let state: FindState | null = null
  const finder = new SongFinder({
    settings: () => ({
      ...DEFAULT_PRACTICE_SETTINGS,
      // Neither applies here.
      allowOctaveDoubling: false,
      strictExtraNotes: false,
    }),
    nextSong: () => song,
    onState: (next) => (state = next),
    onSound: (notes) => sounds.push(notes),
    onChord: ({ numeral }, outcome) => chords.push(`${numeral} ${outcome}`),
    onMixUp: (mixUp) => mixUps.push(mixUp),
    onSongFound: (missed) => songs.push(missed),
    onSongOver: () => more,
  })
  let held = new Set<number>()
  const press = (...notes: number[]) => {
    for (const note of notes) {
      held = new Set([...held, note])
      finder.heldChange(held)
    }
  }
  // All of them, or the ones named.
  const lift = (...notes: number[]) => {
    held = new Set(
      notes.length === 0 ? [] : [...held].filter((n) => !notes.includes(n)),
    )
    finder.heldChange(held)
  }
  const wait = (ms: number) => vi.advanceTimersByTime(ms)
  const begin = () => {
    finder.start()
    wait(INTRO)
  }
  const wrong = (notes: number[]) => {
    press(...notes)
    wait(STALL)
    lift()
  }
  const right = (notes: number[]) => {
    press(...notes)
    wait(EAR_SETTLE_MS)
    lift()
    wait(ADVANCE)
  }
  const now = (): FindState => {
    if (state === null) throw new Error('no song')
    return state
  }
  const lastSound = () => sounds.at(-1) ?? null
  // What the last sound was: its bass notes in order, each once.
  const pitches = () => [...new Set(lastSound()?.map((n) => n.midi))]
  return {
    finder,
    sounds,
    chords,
    mixUps,
    songs,
    press,
    lift,
    wait,
    begin,
    wrong,
    right,
    now,
    raw: () => state,
    lastSound,
    pitches,
  }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('opening a song', () => {
  it('plays home and the song in time, then the first chord, bass first', () => {
    const t = setup()
    t.finder.start()
    expect(t.now()).toMatchObject({ phase: 'listening', at: 0 })
    expect(t.lastSound()).toEqual(playedSong(TRIADS, true).notes)
    t.wait(0)
    expect(t.now().sounding).toBe('home')
    t.wait(INTRO)
    expect(t.now()).toMatchObject({ phase: 'finding', sounding: null })
    expect(t.pitches()).toEqual([48, 64, 67, 72])
    expect(t.lastSound()?.[0]).toEqual({
      midi: 48,
      atMs: 0,
      durationMs: EAR_BASS_MS,
    })
  })

  it('waits for the key that started it to come up', () => {
    const t = setup()
    t.press(60)
    t.finder.start()
    expect(t.now().phase).toBe('lifting')
    expect(t.sounds).toEqual([])
    t.lift()
    expect(t.now().phase).toBe('listening')
  })

  it('counts nothing wrong while the song plays, but takes a right chord', () => {
    const t = setup()
    t.finder.start()
    t.wait(2_300) // past home, into the song
    t.press(...G)
    t.wait(STALL * 2)
    t.lift()
    expect(t.now()).toMatchObject({ phase: 'listening', missCount: 0 })
    t.press(...C)
    t.wait(EAR_SETTLE_MS)
    expect(t.now().phase).toBe('found')
    expect(t.lastSound()).toBeNull()
    expect(t.chords).toEqual(['I first-try'])
  })
})

describe('the home chord before the song', () => {
  it('is no answer when played along with: its name is on the screen', () => {
    const t = setup()
    t.finder.start()
    t.wait(500)
    t.press(...C)
    t.wait(EAR_SETTLE_MS)
    t.lift()
    expect(t.now().phase).toBe('listening')
    expect(t.chords).toEqual([])
    expect(t.sounds).toHaveLength(1)
    // Once the first chord sounds, the same keys are.
    t.wait(2_000)
    t.press(...C)
    t.wait(EAR_SETTLE_MS)
    expect(t.chords).toEqual(['I first-try'])
  })
})

describe('hunting for the bass', () => {
  it('never counts a single key, and answers it with the bass', () => {
    const t = setup()
    t.begin()
    for (const key of [62, 64, 65, 67, 69, 71]) {
      t.press(key)
      t.wait(STALL * 3)
      t.lift()
      expect(t.now()).toMatchObject({ missCount: 0, bassKnown: false })
    }
    const before = t.sounds.length
    t.wait(FIND_REPLY_MS)
    expect(t.sounds).toHaveLength(before + 1)
    expect(t.pitches()).toEqual([48])
  })

  it('says when it is found, in any octave, held or tapped', () => {
    const t = setup()
    t.begin()
    t.press(72)
    expect(t.now().bassKnown).toBe(false)
    t.wait(FIND_BASS_HOLD_MS)
    expect(t.now().bassKnown).toBe(true)
    t.lift()
    t.wait(FIND_REPLY_MS)
    // From here on it is the chord that has to be heard.
    expect(t.pitches()).toEqual([48, 64, 67, 72])

    const tapped = setup()
    tapped.begin()
    tapped.press(36)
    tapped.lift()
    expect(tapped.now().bassKnown).toBe(true)
  })

  it('is found by walking onto it, one key into the next', () => {
    const t = setup()
    t.begin()
    t.press(62)
    t.wait(300)
    t.press(60)
    t.wait(50)
    t.lift(62)
    expect(t.now().bassKnown).toBe(false)
    t.wait(FIND_BASS_HOLD_MS)
    expect(t.now().bassKnown).toBe(true)
  })

  it('does not take the first key of a chord for a try', () => {
    const t = setup()
    t.begin()
    t.press(48)
    t.wait(20)
    t.press(65, 69)
    t.wait(STALL)
    expect(t.now()).toMatchObject({ bassKnown: false, missCount: 1 })
  })

  it('leaves two keys alone, and answers them with the chord', () => {
    const t = setup()
    t.begin()
    t.press(61, 66)
    t.wait(STALL * 3)
    t.lift()
    t.wait(FIND_REPLY_MS)
    expect(t.now().missCount).toBe(0)
    expect(t.pitches()).toEqual([48, 64, 67, 72])
  })
})

describe('finding a chord', () => {
  it('takes any inversion, doubled or not, and goes on once the keys are up', () => {
    const t = setup()
    t.begin()
    t.press(...C)
    t.wait(EAR_SETTLE_MS)
    expect(t.now()).toMatchObject({ phase: 'found', at: 0 })
    t.wait(ADVANCE)
    expect(t.now()).toMatchObject({ phase: 'lifting', at: 1 })
    t.lift()
    expect(t.now()).toMatchObject({ phase: 'finding', at: 1 })
    expect(t.pitches()).toEqual([53, 65, 69, 72])
    t.right(F)
    expect(t.now().at).toBe(2)
    expect(t.chords).toEqual(['I first-try', 'IV first-try'])
  })

  it('passes through a chord on the way to a bigger one', () => {
    const t = setup()
    t.begin()
    t.press(60, 64, 67)
    t.wait(EAR_SETTLE_MS - 10)
    t.press(70)
    t.wait(STALL)
    expect(t.now().note).toEqual({
      kind: 'played',
      chord: { name: 'C dom7', numeral: 'I7' },
    })
  })

  it('names a wrong chord by the key, then plays the hidden one again', () => {
    const t = setup()
    t.begin()
    t.press(...F)
    t.wait(STALL)
    expect(t.now()).toMatchObject({
      phase: 'missed',
      missCount: 1,
      bassKnown: false,
      note: { kind: 'played', chord: { name: 'F maj', numeral: 'IV' } },
    })
    t.lift()
    expect(t.now().phase).toBe('finding')
    expect(t.pitches()).toEqual([48, 64, 67, 72])
    expect(t.mixUps).toEqual([{ asked: 'I', played: 'IV' }])
    t.right(C)
    expect(t.chords).toEqual(['I missed'])
  })

  it('tells the bass on the second miss and the chord on the third', () => {
    const t = setup()
    t.begin()
    t.wrong(F)
    t.wrong(G)
    expect(t.now()).toMatchObject({ bassKnown: true, shown: false })
    t.wrong(F)
    expect(t.now()).toMatchObject({ bassKnown: true, shown: true })
    // A slip past the answer mixes nothing up.
    t.wrong(F)
    expect(t.mixUps).toHaveLength(3)
    t.right(C)
    expect(t.now()).toMatchObject({ bassKnown: false, shown: false })
  })

  it('shows the chord on the second miss when the bass was found', () => {
    const t = setup()
    t.begin()
    t.press(48)
    t.lift()
    t.wrong(F)
    expect(t.now().shown).toBe(false)
    t.wrong(F)
    expect(t.now().shown).toBe(true)
  })

  it('says a note is missing rather than wrong when all of them are in it', () => {
    const t = setup(SEVENTHS)
    t.begin()
    t.press(...Dm)
    t.wait(STALL)
    expect(t.now()).toMatchObject({ missCount: 0, note: { kind: 'more' } })
    t.press(72)
    t.wait(EAR_SETTLE_MS)
    expect(t.chords).toEqual(['ii7 first-try'])
  })

  it('takes a triad for an answer to a seventh chord', () => {
    const t = setup(SEVENTHS)
    t.begin()
    t.press(...G)
    t.wait(STALL)
    expect(t.now().missCount).toBe(1)
  })
})

describe('silence', () => {
  it('brings the chord after the one before it, then the whole song', () => {
    const t = setup()
    t.begin()
    t.right(C)
    t.wait(EAR_BASS_MS + EAR_REPEAT_MS)
    // C's bass and chord, then F's.
    expect(t.pitches()).toEqual([48, 64, 67, 72, 53, 65, 69])
    t.wait(20_000)
    const whole = playedSong(TRIADS, true).notes
    expect(t.sounds).toContainEqual(whole)
    expect(t.now().at).toBe(1)
  })

  it('stops after a while', () => {
    const t = setup()
    t.begin()
    t.wait(30 * 60_000)
    expect(t.sounds.length).toBeLessThanOrEqual(2 + 2 * EAR_MAX_REPEATS)
    const before = t.sounds.length
    t.wait(30 * 60_000)
    expect(t.sounds).toHaveLength(before)
    // Any key brings it back.
    t.press(62)
    t.lift()
    t.wait(FIND_REPLY_MS)
    expect(t.sounds).toHaveLength(before + 1)
  })
})

describe('the end of a song', () => {
  const findAll = (t: ReturnType<typeof setup>) => {
    t.begin()
    t.wrong(G)
    for (const chord of [C, F, G, C]) t.right(chord)
  }

  it('plays it through with its names, deaf to playing along, then the next', () => {
    const t = setup()
    findAll(t)
    expect(t.songs).toEqual([1])
    expect(t.now().phase).toBe('complete')
    expect(t.lastSound()).toEqual(playedSong(TRIADS, false).notes)
    t.press(61, 66, 70)
    t.wait(STALL * 2)
    t.lift()
    expect(t.now()).toMatchObject({ phase: 'complete', missCount: 0 })
    t.wait(playedSong(TRIADS, false).lengthMs)
    expect(t.now()).toMatchObject({ phase: 'listening', at: 0 })
  })

  it('goes on to nothing when the session is over', () => {
    const t = setup(TRIADS, false)
    findAll(t)
    const sounds = t.sounds.length
    t.wait(60_000)
    expect(t.sounds).toHaveLength(sounds)
  })
})

describe('leaving and coming back', () => {
  it('plays the song again and goes on at the same chord', () => {
    const t = setup()
    t.begin()
    t.right(C)
    t.finder.pause()
    expect(t.lastSound()).toBeNull()
    const quiet = t.sounds.length
    t.wait(60_000)
    expect(t.sounds).toHaveLength(quiet)
    t.finder.start()
    expect(t.now()).toMatchObject({ phase: 'listening', at: 1 })
  })

  it('is deaf until it goes on, whatever is played meanwhile', () => {
    const t = setup()
    t.begin()
    t.finder.pause()
    const quiet = t.sounds.length
    t.wrong(F)
    t.right(C)
    t.press(62)
    t.lift()
    t.wait(60_000)
    expect(t.sounds).toHaveLength(quiet)
    expect(t.chords).toEqual([])
    expect(t.mixUps).toEqual([])
    // A key still down then has to come up first, as ever.
    t.press(62)
    t.finder.start()
    expect(t.now()).toMatchObject({ phase: 'lifting', at: 0, missCount: 0 })
  })

  it('asks a chord left on its ✔ no second time', () => {
    const t = setup()
    t.begin()
    t.press(...C)
    t.wait(EAR_SETTLE_MS)
    t.finder.pause()
    t.lift()
    t.finder.start()
    expect(t.now()).toMatchObject({ phase: 'listening', at: 1 })
    expect(t.chords).toHaveLength(1)
  })

  it('plays the end again when it was left there', () => {
    const t = setup()
    t.begin()
    for (const chord of [C, F, G, C]) t.right(chord)
    t.finder.pause()
    t.finder.start()
    expect(t.now().phase).toBe('complete')
    expect(t.songs).toEqual([0])
  })

  it('drops the song on stop', () => {
    const t = setup()
    t.begin()
    t.right(C)
    t.finder.stop()
    expect(t.raw()).toBeNull()
    t.finder.start()
    expect(t.now().at).toBe(0)
  })
})
