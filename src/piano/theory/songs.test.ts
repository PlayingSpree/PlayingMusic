import { describe, expect, it } from 'vitest'
import { chordPitchClasses } from './chordTypes'
import { pitchClass } from './notes'
import { progressionInKey } from './progressions'
import { tuneNotes } from './progressions'
import { getSong, songInMeter, SONGS, tuneInKey, type Song } from './songs'

const WITH_TUNE = SONGS.filter((song) => song.tune)

// The first count of a bar, and the middle one where the bar halves.
const strongCounts = ({ meter, bars }: Song) =>
  bars.flatMap((_, bar) =>
    (meter.counts === 3 ? [0] : [0, meter.counts / 2]).map(
      (count) => bar * meter.counts + count,
    ),
  )

// Where a tune leans on a note outside the chord on a strong count: song by
// song, in counts. All are the tune's own, against its usual harmony.
const LEANS: Record<string, number[]> = {
  'auld-lang-syne': [26],
  'amazing-grace': [39],
  'drunken-sailor': [22],
  'my-bonnie': [3, 27],
  'londonderry-air': [4, 20, 26, 34, 50],
  'michael-row-the-boat-ashore': [18, 22],
  'row-your-boat': [39],
}

describe('songs', () => {
  it('has Auld Lang Syne as it was agreed', () => {
    const tune = getSong('auld-lang-syne').tune ?? []
    expect(tune.map((n) => `${n.start}/${n.length}/${n.midi}`).join(' ')).toBe(
      '-1/1/67 0/1.5/72 1.5/0.5/72 2/1/72 3/1/76 4/1.5/74 5.5/0.5/72 6/1/74 ' +
        '7/1/76 8/1.5/72 9.5/0.5/72 10/1/76 11/1/79 12/3/81 15/1/81 ' +
        '16/1.5/79 17.5/0.5/76 18/1/76 19/1/72 20/1.5/74 21.5/0.5/72 22/1/74 ' +
        '23/1/76 24/1.5/72 25.5/0.5/69 26/1/69 27/1/67 28/4/72',
    )
  })

  it.each(WITH_TUNE.map((song) => [song.id, song] as const))(
    '%s fills its bars',
    (_id, song) => {
      const tune = song.tune ?? []
      const end = song.bars.length * song.meter.counts
      const pickup = -(tune[0]?.start ?? 0)
      expect(pickup).toBeGreaterThanOrEqual(0)
      expect(pickup).toBeLessThan(song.meter.counts)
      tune.slice(1).forEach((note, i) => {
        const before = tune[i]
        expect(note.start).toBe((before?.start ?? 0) + (before?.length ?? 0))
      })
      const last = tune.at(-1)
      const ends = (last?.start ?? 0) + (last?.length ?? 0)
      expect([end, end - pickup]).toContain(ends)
    },
  )

  it.each(WITH_TUNE.map((song) => [song.id, song] as const))(
    '%s lands on its chords, and ends on the tonic',
    (id, song) => {
      const { counts } = song.meter
      const bars = progressionInKey(song, song.key)
      const leans = strongCounts(song).filter((at) => {
        const note = song.tune?.find(
          (n) => n.start <= at && at < n.start + n.length,
        )
        if (!note) return false
        const bar = bars[Math.floor(at / counts)] ?? []
        const chord = bar[Math.floor(((at % counts) / counts) * bar.length)]
        return !(
          chord &&
          chordPitchClasses(chord.chord).includes(pitchClass(note.midi))
        )
      })
      expect(leans).toEqual(LEANS[id] ?? [])
      expect(pitchClass(song.tune?.at(-1)?.midi ?? 0)).toBe(song.key)
    },
  )

  it('stays where a voice or a right hand can follow it', () => {
    for (const { tune = [] } of WITH_TUNE) {
      const midis = tune.map((n) => n.midi)
      expect(Math.min(...midis)).toBeGreaterThanOrEqual(59)
      expect(Math.max(...midis)).toBeLessThanOrEqual(81)
    }
  })

  it('moves a tune to any key by at most half an octave', () => {
    const song = getSong('londonderry-air')
    for (let key = 0; key < 12; key++) {
      const moved = tuneInKey(song, key)
      const by = (moved[0]?.midi ?? 0) - (song.tune?.[0]?.midi ?? 0)
      expect(Math.abs(by)).toBeLessThanOrEqual(6)
      expect(pitchClass(moved.at(-1)?.midi ?? 0)).toBe(key)
    }
  })
})

it('counts a song in eighths, as long as its bars stay as long', () => {
  const song = getSong('greensleeves')
  const eighths = songInMeter(song, { counts: 6, unit: 8 })
  expect(eighths?.bars).toBe(song.bars)
  expect(eighths?.tune?.slice(0, 3)).toEqual([
    { start: -2, length: 2, midi: 69 },
    { start: 0, length: 4, midi: 72 },
    { start: 4, length: 2, midi: 74 },
  ])
  expect(songInMeter(song, { counts: 12, unit: 8 })).toBeNull()
  expect(songInMeter(song, song.meter)).toEqual(song)
})

it('has every note of a tune among the ones its key allows', () => {
  for (const { tune = [], key, mode } of SONGS) {
    for (const { midi } of tune) {
      expect(tuneNotes(key, mode)).toContain(midi % 12)
    }
  }
})
