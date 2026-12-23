import { describe, expect, it } from 'vitest'
import { ALL_PITCH_CLASSES, chordPitchClasses, pitchClass } from '../theory'
import {
  atStep,
  dealSong,
  emptySongsByEar,
  heardNumerals,
  hiddenNotes,
  hiddenSong,
  playedInKey,
  playedSong,
  SONG_STEPS,
  STEP_UP_SONGS,
  topNumeralMixUps,
  withHeard,
  withSong,
  type SongsByEar,
} from './hiddenSongs'

function seededRng(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

const everySong = SONG_STEPS.flatMap(({ songs, mode }) =>
  songs.map((text) => ({ text, mode })),
)

describe('the songs', () => {
  it('are four chords each, never one twice running, and all different', () => {
    for (const { text, mode } of everySong) {
      const { chords } = hiddenSong(text, mode, 0)
      expect(chords).toHaveLength(4)
      chords.forEach(({ numeral }, i) => {
        expect(numeral, text).not.toBe(chords[i - 1]?.numeral)
      })
    }
    expect(new Set(everySong.map((s) => s.text)).size).toBe(everySong.length)
  })

  it('use no chord before the step that adds it', () => {
    const upTo = (step: number) =>
      new Set(
        SONG_STEPS.slice(0, step + 1).flatMap((s) =>
          s.songs.flatMap((text) => text.split(' | ')),
        ),
      )
    expect([...upTo(0)].sort()).toEqual(['I', 'IV', 'V'])
    expect([...upTo(1)].sort()).toEqual(['I', 'IV', 'V', 'vi'])
    expect([...upTo(2)].sort()).toEqual(['I', 'IV', 'V', 'ii', 'iii', 'vi'])
  })
})

describe('the sound of a chord', () => {
  it('lies in one band whatever the chord, over one bass octave', () => {
    for (const { text, mode } of everySong) {
      for (const key of ALL_PITCH_CLASSES) {
        for (const { chord, notes, bass } of hiddenSong(text, mode, key)
          .chords) {
          const upper = notes.filter((n) => n !== bass)
          const mean = upper.reduce((a, b) => a + b, 0) / upper.length
          expect(bass).toBeGreaterThanOrEqual(48)
          expect(bass).toBeLessThan(60)
          expect(pitchClass(bass)).toBe(chord.root)
          expect(Math.min(...upper)).toBeGreaterThan(bass)
          expect(Math.abs(mean - 67)).toBeLessThanOrEqual(2.5)
          expect(new Set(notes.map(pitchClass))).toEqual(
            new Set(chordPitchClasses(chord)),
          )
        }
      }
    }
  })

  it('moves little from chord to chord', () => {
    const [one, five, six, four] = hiddenSong(
      'I | V | vi | IV',
      'major',
      0,
    ).chords
    expect(one?.notes).toEqual([48, 64, 67, 72])
    expect(five?.notes).toEqual([55, 62, 67, 71])
    expect(six?.notes).toEqual([57, 64, 69, 72])
    expect(four?.notes).toEqual([53, 65, 69, 72])
  })

  it('leaves the root of a seventh chord to the bass', () => {
    const [two] = hiddenSong('ii7 | V7 | Imaj7 | vi7', 'major', 0).chords
    if (two === undefined) throw new Error('no chord')
    expect(hiddenNotes(two.chord)).toHaveLength(4)
  })
})

describe('the song in time', () => {
  it('plays home, then each chord with its light', () => {
    const song = hiddenSong('I | IV | V | I', 'major', 0)
    const { notes, sounding, lengthMs } = playedSong(song, true)
    expect(sounding.map((s) => s.what)).toEqual([
      'home',
      null,
      0,
      1,
      2,
      3,
      null,
    ])
    // Each light comes on with that chord's bass.
    song.chords.forEach(({ bass }, i) => {
      const at = sounding.find((s) => s.what === i)?.atMs
      expect(notes.filter((n) => n.atMs === at).map((n) => n.midi)).toEqual([
        bass,
      ])
    })
    for (const { atMs, durationMs } of notes) {
      expect(atMs + durationMs).toBeLessThanOrEqual(lengthMs)
    }
    expect(playedSong(song, false).sounding[0]).toEqual({ atMs: 0, what: 0 })
  })
})

describe('growing', () => {
  const play = (record: SongsByEar, missed: number[]) =>
    missed.reduce(withSong, record)

  it('opens a step after five songs with 16 of 20 chords heard', () => {
    const start = emptySongsByEar()
    expect(play(start, [0, 0, 0, 0]).step).toBe(0)
    expect(play(start, [1, 1, 1, 1, 0])).toMatchObject({ step: 1, recent: [] })
    expect(play(start, [1, 1, 1, 1, 1]).step).toBe(0)
    // The last five count, so a bad start is left behind.
    expect(play(start, [4, 4, 1, 1, 1, 1, 0]).step).toBe(1)
  })

  it('never goes back, and stays at the last step', () => {
    const last = atStep(emptySongsByEar(), SONG_STEPS.length - 1)
    expect(play(last, Array<number>(20).fill(4)).step).toBe(last.step)
    const after = play(last, Array<number>(20).fill(0))
    expect(after.step).toBe(last.step)
    expect(after.recent).toHaveLength(STEP_UP_SONGS)
  })
})

describe('dealing', () => {
  const deal = (record: SongsByEar, count: number) => {
    const rng = seededRng(7)
    const dealt: string[] = []
    for (let i = 0; i < count; i++) {
      dealt.push(dealSong(record, dealt, rng).text)
    }
    return dealt
  }

  it('gives half to the newest step and nothing from beyond it', () => {
    const dealt = deal(atStep(emptySongsByEar(), 2), 400)
    const from = (step: number) =>
      dealt.filter((text) => SONG_STEPS[step]?.songs.includes(text)).length
    expect(from(2)).toBeGreaterThan(160)
    expect(from(2)).toBeLessThan(240)
    expect(from(0)).toBeGreaterThan(40)
    expect(from(1)).toBeGreaterThan(40)
    expect(from(3) + from(4)).toBe(0)
  })

  it('brings no song back within three', () => {
    const dealt = deal(emptySongsByEar(), 200)
    dealt.forEach((text, i) => {
      expect(dealt.slice(Math.max(0, i - 3), i)).not.toContain(text)
    })
  })

  it('leans on the numerals that go wrong', () => {
    let record = atStep(emptySongsByEar(), 2)
    const withThree = (r: SongsByEar) =>
      deal(r, 400).filter((text) => text.split(' | ').includes('iii')).length
    const before = withThree(record)
    for (let i = 0; i < 10; i++) record = withHeard(record, 'iii', 'missed')
    expect(withThree(record)).toBeGreaterThan(before * 1.15)
  })
})

describe('what was played', () => {
  const named = (notes: number[], key: number, mode: 'major' | 'minor') =>
    playedInKey(new Set(notes), { key, mode })

  it('is named by the key, in any inversion', () => {
    expect(named([60, 65, 69], 0, 'major')).toEqual({
      name: 'F maj',
      numeral: 'IV',
    })
    // A♭ in C minor, never G♯.
    expect(named([56, 60, 63], 0, 'minor')).toEqual({
      name: 'A♭ maj',
      numeral: '♭VI',
    })
  })

  it('takes the name the songs use when there are two', () => {
    // C E G A: vi7 and not I6.
    expect(named([60, 64, 67, 69], 0, 'major')?.numeral).toBe('vi7')
  })

  it('names one from outside the key, and none for no chord', () => {
    expect(named([61, 65, 68], 0, 'major')?.numeral).toBe('♭II')
    expect(named([60, 61, 62], 0, 'major')).toBeNull()
  })
})

describe('the results', () => {
  it('count first tries by numeral, in the order they are learned', () => {
    expect(
      heardNumerals([
        { numeral: 'vi', outcome: 'missed' },
        { numeral: 'IV', outcome: 'first-try' },
        { numeral: 'I', outcome: 'first-try' },
        { numeral: 'vi', outcome: 'first-try' },
      ]),
    ).toEqual([
      { numeral: 'I', firstTry: 1, total: 1 },
      { numeral: 'IV', firstTry: 1, total: 1 },
      { numeral: 'vi', firstTry: 1, total: 2 },
    ])
  })

  it('keep the two ways round of a mix-up apart, most first', () => {
    const mixUp = (asked: string, played: string) => ({ asked, played })
    expect(
      topNumeralMixUps([
        mixUp('IV', 'ii'),
        mixUp('ii', 'IV'),
        mixUp('ii', 'IV'),
        mixUp('I', 'vi'),
        mixUp('vi', 'I'),
      ]),
    ).toEqual([
      { asked: 'ii', played: 'IV', count: 2 },
      { asked: 'IV', played: 'ii', count: 1 },
      { asked: 'I', played: 'vi', count: 1 },
    ])
  })
})
