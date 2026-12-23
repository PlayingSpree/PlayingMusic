import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseBars, spellRoot, type OwnProgression } from '../theory'
import type { ChordPool } from './presets'
import { DEFAULT_PRACTICE_SETTINGS, type PracticeSettings } from './settings'
import {
  buildProgression,
  loopsPerPhrase,
  romanNumeral,
  SONG_BEATS_PER_BAR,
  SONG_LOOPS_PER_PHRASE,
  songChordLabel,
  SongEngine,
  type SongChord,
  type SongState,
} from './song'
import {
  DEFAULT_SONG_PROGRESSION,
  nextSongKey,
  SONG_PROGRESSIONS,
  songChordsInKey,
  songInKey,
  type SongInKey,
} from './songProgressions'

// 60 BPM default → one beat per second.
const BEAT = 60_000 / DEFAULT_PRACTICE_SETTINGS.songTempoBpm
const BAR = BEAT * SONG_BEATS_PER_BAR

const diatonic = (key: number): ChordPool => ({ kind: 'diatonic', key })

describe('buildProgression (§6.5)', () => {
  it('starts a diatonic pool on I and respects the chord count', () => {
    for (const count of [2, 3, 4]) {
      const progression = buildProgression(diatonic(0), count, () => 0.5)
      expect(progression).toHaveLength(count)
      expect(progression[0]).toEqual({ degree: 0, root: 0, typeId: 'maj' })
    }
  })

  it('never picks vii° and never repeats a chord', () => {
    for (let seed = 0; seed < 20; seed++) {
      let calls = 0
      const rng = () => (((seed + 1) * (calls++ + 7)) % 13) / 13
      const progression = buildProgression(diatonic(2), 4, rng)
      const degrees = progression.map((c) => c.degree)
      expect(degrees).not.toContain(6)
      expect(new Set(degrees).size).toBe(degrees.length)
    }
  })

  it('resolves roots and qualities from the key', () => {
    // rng always 0 picks the lowest remaining degree: I ii iii IV in G.
    expect(buildProgression(diatonic(7), 4, () => 0)).toEqual([
      { degree: 0, root: 7, typeId: 'maj' },
      { degree: 1, root: 9, typeId: 'min' },
      { degree: 2, root: 11, typeId: 'min' },
      { degree: 3, root: 0, typeId: 'maj' },
    ])
  })

  it('clamps a junk chord count into 2-4', () => {
    expect(buildProgression(diatonic(0), 99, () => 0)).toHaveLength(4)
    expect(buildProgression(diatonic(0), 1, () => 0)).toHaveLength(2)
  })

  it('draws a non-diatonic pool uniform-random with no degree and no repeat', () => {
    const pool: ChordPool = {
      kind: 'product',
      roots: [0, 4],
      chordTypes: ['maj', 'min'],
    }
    // rng 0 picks the first remaining candidate each time (poolChords order).
    expect(buildProgression(pool, 4, () => 0)).toEqual([
      { degree: null, root: 0, typeId: 'maj' },
      { degree: null, root: 0, typeId: 'min' },
      { degree: null, root: 4, typeId: 'maj' },
      { degree: null, root: 4, typeId: 'min' },
    ])
  })

  it('clamps the length to the pool’s distinct chords', () => {
    const pool: ChordPool = {
      kind: 'explicit',
      chords: [
        { root: 0, typeId: 'maj' },
        { root: 0, typeId: 'maj' }, // duplicate — collapses
        { root: 7, typeId: 'maj' },
      ],
    }
    const progression = buildProgression(pool, 4, () => 0)
    expect(progression.map((c) => c.root)).toEqual([0, 7])
  })
})

describe('the real progressions (§6.5)', () => {
  it('has the ones asked for, one chord to a bar', () => {
    const ids = SONG_PROGRESSIONS.map((p) => p.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'one-five-six-four',
        'two-five-one',
        'minor-one-six-four-five',
        'minor-two-five-one',
        'twelve-bar-blues',
        'twelve-bar-blues-sevenths',
        'minor-blues',
      ]),
    )
    expect(ids).not.toContain('bass-run-down')
    for (const progression of SONG_PROGRESSIONS) {
      expect(songChordsInKey({ progression, key: 0 })).toHaveLength(
        progression.bars.length,
      )
    }
  })

  it('comes round to every key', () => {
    const keys = new Set<number>()
    for (let key = 0; !keys.has(key); key = nextSongKey(key)) keys.add(key)
    expect(keys.size).toBe(12)
  })
})

describe('a progression of the player’s own (§6.5)', () => {
  // As typed: | Am | F C/E | A7 |
  const own: OwnProgression = {
    id: 'progression-abc123',
    name: 'Mine',
    mode: 'minor',
    key: 9,
    bars: parseBars('i | ♭VI ♭III/5 | I7'),
  }

  it('gives every chord a bar and leaves the bass out', () => {
    const chords = songChordsInKey({ progression: own, key: 9 })
    expect(chords.map((c) => c.named?.numeral)).toEqual([
      'i',
      '♭VI',
      '♭III',
      'I7',
    ])
    expect(chords.map((c) => songChordLabel(c.named!.root, c.typeId))).toEqual([
      'Am',
      'F',
      'C',
      'A7',
    ])
  })

  it('is what the settings name, and the default once it is gone', () => {
    const picked = { songProgression: own.id, songKey: 4 }
    expect(songInKey(picked, [own])).toEqual({ progression: own, key: 4 })
    expect(songInKey(picked, [])?.progression.id).toBe(DEFAULT_SONG_PROGRESSION)
    expect(songInKey({ ...picked, songProgression: null }, [own])).toBeNull()
  })

  it('goes round once when it is as long as a song', () => {
    expect([4, 5, 16, 17, 64].map(loopsPerPhrase)).toEqual([4, 2, 2, 1, 1])
  })
})

describe('romanNumeral / songChordLabel', () => {
  it('names all seven degrees', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(romanNumeral)).toEqual([
      'I',
      'ii',
      'iii',
      'IV',
      'V',
      'vi',
      'vii°',
    ])
  })

  it('labels chips compactly', () => {
    expect(songChordLabel(spellRoot(0), 'maj')).toBe('C')
    expect(songChordLabel(spellRoot(9), 'min')).toBe('Am')
    expect(songChordLabel(spellRoot(0), 'dom7')).toBe('C7')
    expect(songChordLabel(spellRoot(0), 'maj7')).toBe('Cmaj7')
    expect(songChordLabel(spellRoot(0), 'dim')).toBe('C°')
  })
})

// The engine on random chords, which is what most of its rules are about.
describe('SongEngine (§6.5 clock-paced lifecycle)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  function harness(overrides: Partial<PracticeSettings> = {}) {
    let settings: PracticeSettings = {
      ...DEFAULT_PRACTICE_SETTINGS,
      songProgression: null,
      ...overrides,
    }
    const states: SongState[] = []
    const barResults: { chord: SongChord; hit: boolean }[] = []
    const phraseEnds: (SongInKey | null)[] = []
    const engine = new SongEngine({
      settings: () => settings,
      now: () => Date.now(),
      rng: () => 0, // deterministic: lowest remaining degree each pick
      onState: (state) => states.push(state),
      onBarResult: (chord, hit) => barResults.push({ chord, hit }),
      onPhraseEnd: (inKey) => {
        phraseEnds.push(inKey)
        if (inKey === null || !settings.songKeyMoves) return
        settings = { ...settings, songKey: nextSongKey(inKey.key) }
      },
    })
    return {
      engine,
      states,
      barResults,
      phraseEnds,
      last: () => states[states.length - 1]!,
      updateSettings(patch: Partial<PracticeSettings>) {
        settings = { ...settings, ...patch }
      },
    }
  }

  // rng () => 0 in C major: I ii iii IV = C maj, D min, E min, F maj.
  const C_MAJOR = new Set([60, 64, 67])
  const D_MINOR = new Set([62, 65, 69])

  it('counts in for one bar, emitting a beat per interval', () => {
    const h = harness()
    h.engine.start(diatonic(0))
    expect(h.states).toHaveLength(1)
    expect(h.last()).toMatchObject({ countingIn: true, beat: 0, beatInBar: 0 })

    vi.advanceTimersByTime(BEAT * 3)
    expect(h.last()).toMatchObject({ countingIn: true, beat: 3, beatInBar: 3 })
    expect(h.barResults).toHaveLength(0)

    vi.advanceTimersByTime(BEAT)
    expect(h.last()).toMatchObject({
      countingIn: false,
      loopIndex: 0,
      barIndex: 0,
      beat: 4,
      beatInBar: 0,
    })
  })

  it('judges notes already held when the bar starts (legato)', () => {
    const h = harness()
    h.engine.start(diatonic(0))
    h.engine.heldChange(C_MAJOR)
    expect(h.last().hitCount).toBe(0) // count-in never judges

    vi.advanceTimersByTime(BAR) // count-in over, bar 0 begins
    expect(h.last().hitCount).toBe(1)
    expect(h.last().results).toEqual([null, null, null, null])

    vi.advanceTimersByTime(BAR) // bar 0 completes
    expect(h.barResults).toEqual([
      { chord: { degree: 0, root: 0, typeId: 'maj' }, hit: true },
    ])
    expect(h.last().results).toEqual([true, null, null, null])
    expect(h.last().barIndex).toBe(1)
  })

  it('a mid-bar match counts as a hit, stamped only at bar end', () => {
    const h = harness()
    h.engine.start(diatonic(0))
    vi.advanceTimersByTime(BAR + BEAT) // one beat into bar 0
    h.engine.heldChange(C_MAJOR)
    expect(h.last().hitCount).toBe(1)
    expect(h.last().results).toEqual([null, null, null, null])
    h.engine.heldChange(new Set())
    vi.advanceTimersByTime(BAR - BEAT)
    expect(h.last().results).toEqual([true, null, null, null])
  })

  it('counts in afresh after the clock stood still, judging nothing', () => {
    const h = harness()
    h.engine.start(diatonic(0))
    vi.advanceTimersByTime(BAR * 2 + BEAT) // into bar 1; bar 0 was a miss
    expect(h.barResults).toHaveLength(1)
    const { beat } = h.last()

    vi.setSystemTime(Date.now() + 30 * 60_000) // the computer slept
    vi.advanceTimersByTime(BEAT)
    expect(h.barResults).toHaveLength(1)
    expect(h.last()).toMatchObject({
      countingIn: true,
      beat: beat + 1,
      beatInBar: 0,
    })
    vi.advanceTimersByTime(BAR * 2) // the count-in, then a bar at tempo
    expect(h.barResults).toHaveLength(2)
  })

  it('catches up a beat or two of lateness without losing the bar', () => {
    const h = harness()
    h.engine.start(diatonic(0))
    vi.advanceTimersByTime(BAR + BEAT)
    vi.setSystemTime(Date.now() + BEAT * 2)
    vi.advanceTimersByTime(BEAT + 10)
    expect(h.last().countingIn).toBe(false)
    expect(h.last().barIndex).toBe(1)
  })

  it('an untouched or wrong bar is a miss at the boundary', () => {
    const h = harness()
    h.engine.start(diatonic(0))
    vi.advanceTimersByTime(BAR) // bar 0 (C maj) starts
    h.engine.heldChange(new Set([60, 61])) // C + C# — never matches
    h.engine.heldChange(new Set())
    vi.advanceTimersByTime(BAR) // bar 0 → miss; bar 1 (D min) starts
    vi.advanceTimersByTime(BAR) // bar 1 untouched → miss
    expect(h.barResults.map((r) => r.hit)).toEqual([false, false])
    expect(h.last().results).toEqual([false, false, null, null])
  })

  it('a hit is not double-counted within a bar', () => {
    const h = harness()
    h.engine.start(diatonic(0))
    vi.advanceTimersByTime(BAR)
    h.engine.heldChange(C_MAJOR)
    h.engine.heldChange(new Set())
    h.engine.heldChange(C_MAJOR)
    expect(h.last().hitCount).toBe(1)
  })

  it('match settings flow into judging', () => {
    const h = harness({ strictExtraNotes: false })
    h.engine.start(diatonic(0))
    vi.advanceTimersByTime(BAR)
    h.engine.heldChange(new Set([...C_MAJOR, 61])) // extra note tolerated
    expect(h.last().hitCount).toBe(1)

    const strict = harness()
    strict.engine.start(diatonic(0))
    vi.advanceTimersByTime(BAR)
    strict.engine.heldChange(new Set([...C_MAJOR, 61]))
    expect(strict.states[strict.states.length - 1]!.hitCount).toBe(0)
  })

  it('loops the progression and summarizes the phrase into the next count-in', () => {
    const h = harness()
    h.engine.start(diatonic(0))
    // Hold C maj forever: every C-maj bar hits, everything else misses.
    h.engine.heldChange(C_MAJOR)

    const phraseBars = 4 * SONG_LOOPS_PER_PHRASE
    vi.advanceTimersByTime(BAR + phraseBars * BAR) // count-in + full phrase
    expect(h.barResults).toHaveLength(phraseBars)

    const state = h.last()
    expect(state.countingIn).toBe(true)
    expect(state.phraseSummary).not.toBeNull()
    expect(
      state.phraseSummary!.map((s) => ({ hits: s.hits, loops: s.loops })),
    ).toEqual([
      { hits: SONG_LOOPS_PER_PHRASE, loops: SONG_LOOPS_PER_PHRASE }, // C maj
      { hits: 0, loops: SONG_LOOPS_PER_PHRASE },
      { hits: 0, loops: SONG_LOOPS_PER_PHRASE },
      { hits: 0, loops: SONG_LOOPS_PER_PHRASE },
    ])
    // A fresh progression is live and the summary clears when bars resume.
    vi.advanceTimersByTime(BAR)
    expect(h.last().phraseSummary).toBeNull()
    expect(h.last().countingIn).toBe(false)
    // The second D-min bar of the new phrase still judges correctly.
    vi.advanceTimersByTime(BAR)
    h.engine.heldChange(D_MINOR)
    expect(h.last().hitCount).toBeGreaterThan(SONG_LOOPS_PER_PHRASE)
  })

  it('reads tempo fresh each beat', () => {
    const h = harness()
    h.engine.start(diatonic(0))
    h.updateSettings({ songTempoBpm: 120 }) // 500 ms beats from the next tick
    vi.advanceTimersByTime(BEAT) // the already-scheduled 1000 ms beat
    expect(h.last().beat).toBe(1)
    vi.advanceTimersByTime(500)
    expect(h.last().beat).toBe(2)
    vi.advanceTimersByTime(499)
    expect(h.last().beat).toBe(2)
    vi.advanceTimersByTime(1)
    expect(h.last().beat).toBe(3)
  })

  it('does not drift: beats stay locked to absolute time', () => {
    const h = harness({ songTempoBpm: 100 }) // 600 ms
    h.engine.start(diatonic(0))
    vi.advanceTimersByTime(600 * 60)
    expect(h.last().beat).toBe(60)
  })

  it('setPool rebuilds the progression and counts in again, recording nothing', () => {
    const h = harness()
    h.engine.start(diatonic(0))
    vi.advanceTimersByTime(BAR + BEAT) // one beat into bar 0
    h.engine.setPool(diatonic(7))
    expect(h.barResults).toHaveLength(0) // in-flight bar abandoned silently
    const state = h.last()
    expect(state.countingIn).toBe(true)
    expect(state.progression[0]).toEqual({ degree: 0, root: 7, typeId: 'maj' })
    expect(state.phraseSummary).toBeNull()
  })

  it('stop() halts the clock silently', () => {
    const h = harness()
    h.engine.start(diatonic(0))
    vi.advanceTimersByTime(BAR)
    const emitted = h.states.length
    h.engine.stop()
    vi.advanceTimersByTime(BAR * 10)
    expect(h.states).toHaveLength(emitted)
    expect(h.barResults).toHaveLength(0)
    h.engine.heldChange(C_MAJOR) // ignored while stopped
    expect(h.states).toHaveLength(emitted)
  })

  describe('on a real progression', () => {
    const labels = (state: SongState) =>
      state.progression.map((chord) =>
        songChordLabel(chord.named!.root, chord.typeId),
      )

    it('plays it in its key, named and numbered by the key', () => {
      const h = harness({ songProgression: 'one-five-six-four', songKey: 3 })
      h.engine.start(diatonic(0)) // the preset's pool has no say
      expect(labels(h.last())).toEqual(['E♭', 'B♭', 'Cm', 'A♭'])
      expect(h.last().progression.map((c) => c.named?.numeral)).toEqual([
        'I',
        'V',
        'vi',
        'IV',
      ])
      expect(h.last().inKey?.key).toBe(3)
    })

    it('moves up a fifth after the phrase, or stays', () => {
      const h = harness({ songProgression: 'one-five-six-four' })
      h.engine.start(diatonic(0))
      vi.advanceTimersByTime(BAR + 4 * SONG_LOOPS_PER_PHRASE * BAR)
      expect(labels(h.last())).toEqual(['G', 'D', 'Em', 'C'])
      // The summary under the count-in is still the last key's.
      const [first] = h.last().phraseSummary!
      expect(songChordLabel(first!.chord.named!.root, 'maj')).toBe('C')

      const still = harness({
        songProgression: 'one-five-six-four',
        songKeyMoves: false,
      })
      still.engine.start(diatonic(0))
      vi.advanceTimersByTime(BAR + 4 * SONG_LOOPS_PER_PHRASE * BAR)
      expect(labels(still.last())).toEqual(['C', 'G', 'Am', 'F'])
      expect(still.phraseEnds).toHaveLength(1)
    })

    it('goes round a long one twice, and records its changes only', () => {
      const h = harness({ songProgression: 'twelve-bar-blues' })
      h.engine.start(diatonic(0))
      expect(h.last().loops).toBe(2)
      h.engine.heldChange(C_MAJOR) // held for good: every bar of I lands
      vi.advanceTimersByTime(BAR + 12 * BAR)
      // I I I I  IV IV I I  V IV I I
      const once = [true, false, true, false, false, true]
      expect(h.barResults.map((r) => r.hit)).toEqual(once)
      // The bars that keep the chord are stamped all the same.
      vi.advanceTimersByTime(4 * BAR)
      expect(h.last().results.slice(0, 5)).toEqual([
        true,
        true,
        true,
        true,
        null,
      ])
      // Round again, I follows I: no change to record or chime for.
      expect(h.barResults).toHaveLength(once.length)
      expect(h.last().hitCount).toBe(3)

      vi.advanceTimersByTime(8 * BAR)
      expect(h.last().countingIn).toBe(true)
      expect(h.barResults).toHaveLength(2 * once.length - 1)
      // One tally to a chord, over all its bars.
      expect(
        h
          .last()
          .phraseSummary!.map(({ chord, hits, loops }) => [
            chord.named!.numeral,
            hits,
            loops,
          ]),
      ).toEqual([
        ['I', 16, 16],
        ['IV', 0, 6],
        ['V', 0, 2],
      ])
    })
  })

  it('chord count is read at each new progression', () => {
    const h = harness({ songChordCount: 2 })
    h.engine.start(diatonic(0))
    expect(h.last().progression).toHaveLength(2)
    h.updateSettings({ songChordCount: 3 })
    // Finish the phrase: count-in + 2 bars × loops.
    vi.advanceTimersByTime(BAR + 2 * SONG_LOOPS_PER_PHRASE * BAR)
    expect(h.last().progression).toHaveLength(3)
  })
})
