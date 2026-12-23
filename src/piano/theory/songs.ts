import type { PitchClass } from './notes'
import { parseBars, type Progression } from './progressions'
import { spellingOf } from './spelling'

// Traditional songs: a progression in the song's own key and meter, with the
// tune where one is written down. The tunes are the traditional ones, all long
// out of copyright, and there are no lyrics. Nothing here is made up: a song
// whose tune isn't certain has none.

export interface Meter {
  counts: number // in a bar: 4 in 4/4, 6 in 6/8
  unit: 4 | 8 // what one count is: a quarter note or an eighth
}

export interface TuneNote {
  start: number // in counts from the first bar; a pickup is below 0
  length: number // in counts
  midi: number // in the song's own key
}

export interface Song extends Progression {
  meter: Meter
  key: PitchClass // the one the tune is written in
  tune?: readonly TuneNote[]
}

const FOUR_FOUR: Meter = { counts: 4, unit: 4 }
const THREE_FOUR: Meter = { counts: 3, unit: 4 }
const SIX_EIGHT: Meter = { counts: 6, unit: 8 }

// 'C5:2 B4 A4:.5 | ~:1' — a note name with its octave, then its length in counts
// (1 when left out); ~ holds the note before it on. Every bar has to add up,
// so a slip in the data can't shift the rest of the tune. What stands before the
// first | is the pickup, and the last bar may leave room for it.
function tune(meter: Meter, text: string): TuneNote[] {
  const notes: TuneNote[] = []
  const bars = text.split('|').map((bar) =>
    bar
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((token) => {
        const [name = '', length = '1'] = token.split(':')
        return { name, length: Number(length) }
      }),
  )
  const lengths = bars.map((bar) => bar.reduce((sum, n) => sum + n.length, 0))
  const pickup = lengths[0] ?? 0
  let start = -pickup
  bars.forEach((bar, i) => {
    const length = lengths[i]
    const isLast = i === bars.length - 1
    if (
      i > 0 &&
      length !== meter.counts &&
      !(isLast && length === meter.counts - pickup)
    ) {
      throw new Error(`Bar ${i} of a tune holds ${length}: ${text}`)
    }
    for (const note of bar) {
      const last = notes.at(-1)
      if (note.name === '~') {
        if (last) last.length += note.length
      } else {
        const { letter, accidental } = spellingOf(note.name.slice(0, -1))
        const natural = spellingOf(letter).pc
        const octave = Number(note.name.slice(-1))
        notes.push({
          start,
          length: note.length,
          midi: (octave + 1) * 12 + natural + accidental,
        })
      }
      start += note.length
    }
  })
  return notes
}

export const SONGS: readonly Song[] = [
  {
    id: 'auld-lang-syne',
    name: 'Auld Lang Syne',
    mode: 'major',
    key: 0,
    meter: FOUR_FOUR,
    bars: parseBars('I | V | I | IV | I | V | IV V | I'),
    tune: tune(
      FOUR_FOUR,
      `G4 | C5:1.5 C5:.5 C5 E5 | D5:1.5 C5:.5 D5 E5
      | C5:1.5 C5:.5 E5 G5 | A5:3 A5 | G5:1.5 E5:.5 E5 C5
      | D5:1.5 C5:.5 D5 E5 | C5:1.5 A4:.5 A4 G4 | C5:4`,
    ),
  },
  {
    id: 'amazing-grace',
    name: 'Amazing Grace',
    mode: 'major',
    key: 7,
    meter: THREE_FOUR,
    bars: parseBars(
      'I | I | IV | I | I | I | V | V | I | I | IV | I | I | V7 | I | I',
    ),
    tune: tune(
      THREE_FOUR,
      `D4 | G4:2 B4:.5 G4:.5 | B4:2 A4 | G4:2 E4 | D4:2 D4
      | G4:2 B4:.5 G4:.5 | B4:2 A4 | D5:3 | ~:2 B4
      | D5:1.5 B4:.5 D5:.5 B4:.5 | G4:2 D4 | E4:1.5 G4:.5 G4:.5 E4:.5 | D4:2 D4
      | G4:2 B4:.5 G4:.5 | B4:2 A4 | G4:3 | ~:2`,
    ),
  },
  {
    id: 'silent-night',
    name: 'Silent Night',
    mode: 'major',
    key: 0,
    meter: THREE_FOUR,
    bars: parseBars(
      `I | I | I | I | V | V | I | I | IV | IV | I | I
      | IV | IV | I | I | V | V7 | I | I | I | V7 | I | I`,
    ),
    tune: tune(
      THREE_FOUR,
      `| G4:1.5 A4:.5 G4 | E4:3 | G4:1.5 A4:.5 G4 | E4:3
      | D5:2 D5 | B4:3 | C5:2 C5 | G4:3
      | A4:2 A4 | C5:1.5 B4:.5 A4 | G4:1.5 A4:.5 G4 | E4:3
      | A4:2 A4 | C5:1.5 B4:.5 A4 | G4:1.5 A4:.5 G4 | E4:3
      | D5:2 D5 | F5:1.5 D5:.5 B4 | C5:3 | E5:3
      | C5 G4 E4 | G4:1.5 F4:.5 D4 | C4:3 | ~:3`,
    ),
  },
  {
    id: 'drunken-sailor',
    name: 'Drunken Sailor',
    mode: 'minor',
    key: 2,
    meter: FOUR_FOUR,
    bars: parseBars('i | i | ♭VII | ♭VII | i | i | ♭VII | i'),
    tune: tune(
      FOUR_FOUR,
      `| A4 A4:.5 A4:.5 A4 A4:.5 A4:.5 | A4 D4 F4 A4
      | G4 G4:.5 G4:.5 G4 G4:.5 G4:.5 | G4 C4 E4 G4
      | A4 A4:.5 A4:.5 A4 A4:.5 A4:.5 | A4 B4 C5 D5 | C5 A4 G4 E4 | D4:2 D4:2`,
    ),
  },
  {
    // The verse, then the chorus.
    id: 'my-bonnie',
    name: 'My Bonnie',
    mode: 'major',
    key: 7,
    meter: THREE_FOUR,
    bars: parseBars(
      `I | IV | I | I | I | II7 | V | V | I | IV | I | I | IV | V7 | I | I
      | I | I7 | IV | II7 | V7 | V7 | I | I | I | I7 | IV | II7 | V7 | V7 | I | I`,
    ),
    tune: tune(
      THREE_FOUR,
      `D4 | B4 A4 G4 | A4 G4 E4 | D4 B3:2 | ~:2 D4
      | B4 A4 G4 | G4 F♯4 G4 | A4:3 | ~:2 D4
      | B4 A4 G4 | A4 G4 E4 | D4 B3:2 | ~:2 D4
      | E4 A4 G4 | F♯4 E4 F♯4 | G4:3 | ~:3
      | D4:3 | G4:3 | E4:3 | A4:3 | F♯4 F♯4 F♯4 | F♯4 E4 F♯4 | G4:2 A4 | B4:3
      | D4:3 | G4:3 | E4:3 | A4:3 | F♯4 F♯4 F♯4 | F♯4 E4 F♯4 | G4:3 | ~:2`,
    ),
  },
  {
    id: 'londonderry-air',
    name: 'Londonderry Air',
    mode: 'major',
    key: 5,
    meter: FOUR_FOUR,
    bars: parseBars(
      `I | IV | I | V | I | IV | I V | I
      | I IV | I | vi V | V | I IV | I | I V | I`,
    ),
    tune: tune(
      FOUR_FOUR,
      `E4:.5 F4:.5 G4:.5 | A4:1.5 G4:.5 A4:.5 D5:.5 C5:.5 A4:.5
      | G4:.5 F4:.5 D4:1.5 F4:.5 A4:.5 B♭4:.5
      | C5:1.5 D5:.5 C5:.5 A4:.5 F4:.5 A4:.5 | G4:2.5 E4:.5 F4:.5 G4:.5
      | A4:1.5 G4:.5 A4:.5 D5:.5 C5:.5 A4:.5 | G4:.5 F4:.5 D4:1.5 E4:.5 F4:.5 G4:.5
      | A4:1.5 B♭4:.5 A4:.5 G4:.5 F4:.5 G4:.5 | F4:2.5 C5:.5 D5:.5 E5:.5
      | F5:1.5 E5:.5 E5:.5 D5:.5 C5:.5 A4:.5 | C5:.5 A4:.5 F4:1.5 C5:.5 D5:.5 E5:.5
      | F5:1.5 E5:.5 E5:.5 D5:.5 C5:.5 A4:.5 | G4:2.5 C5:.5 C5:.5 C5:.5
      | A5:1.5 G5:.5 G5:.5 F5:.5 D5:.5 F5:.5 | C5:.5 A4:.5 F4:1.5 E4:.5 F4:.5 G4:.5
      | A4:.5 D5:.5 C5:.5 A4:.5 G4:.5 F4:.5 D4:.5 E4:.5 | F4:2.5`,
    ),
  },
  {
    // The verse, then the refrain. Often written in 6/8: two of these bars are
    // then one.
    id: 'greensleeves',
    name: 'Greensleeves',
    mode: 'minor',
    key: 9,
    meter: THREE_FOUR,
    bars: parseBars(
      `i | i | ♭VII | ♭VII | ♭VI | ♭VI | V | V
      | i | i | ♭VII | ♭VII | ♭VI | V | i | i
      | ♭III | ♭III | ♭VII | ♭VII | ♭VI | ♭VI | V | V
      | ♭III | ♭III | ♭VII | ♭VII | ♭VI | V | i | i`,
    ),
    tune: tune(
      THREE_FOUR,
      `A4 | C5:2 D5 | E5:1.5 F5:.5 E5 | D5:2 B4 | G4:1.5 A4:.5 B4
      | C5:2 A4 | A4:1.5 G♯4:.5 A4 | B4:2 G♯4 | E4:2 A4
      | C5:2 D5 | E5:1.5 F5:.5 E5 | D5:2 B4 | G4:1.5 A4:.5 B4
      | C5:1.5 B4:.5 A4 | G♯4:1.5 F♯4:.5 G♯4 | A4:3 | ~:3
      | G5:3 | G5:1.5 F5:.5 E5 | D5:2 B4 | G4:1.5 A4:.5 B4
      | C5:2 A4 | A4:1.5 G♯4:.5 A4 | B4:2 G♯4 | E4:3
      | G5:3 | G5:1.5 F5:.5 E5 | D5:2 B4 | G4:1.5 A4:.5 B4
      | C5:1.5 B4:.5 A4 | G♯4:1.5 F♯4:.5 G♯4 | A4:3 | ~:2`,
    ),
  },
  {
    id: 'michael-row-the-boat-ashore',
    name: 'Michael, Row the Boat Ashore',
    mode: 'major',
    key: 0,
    meter: FOUR_FOUR,
    bars: parseBars('I | I | IV | I | iii | ii | I V | I'),
    tune: tune(
      FOUR_FOUR,
      `C4 E4 | G4:1.5 E4:.5 G4 A4 | G4:2 E4 G4 | A4:4 | G4:2 E4 G4
      | G4:1.5 E4:.5 F4 E4 | D4:2 C4 D4 | E4:2 D4:2 | C4:2`,
    ),
  },
  {
    id: 'row-your-boat',
    name: 'Row, Row, Row Your Boat',
    mode: 'major',
    key: 0,
    meter: SIX_EIGHT,
    bars: parseBars('I | I | I | I | I | I | V7 | I'),
    tune: tune(
      SIX_EIGHT,
      `| C4:3 C4:3 | C4:2 D4 E4:3 | E4:2 D4 E4:2 F4 | G4:6
      | C5 C5 C5 G4 G4 G4 | E4 E4 E4 C4 C4 C4 | G4:2 F4 E4:2 D4 | C4:6`,
    ),
  },
  {
    id: 'house-of-the-rising-sun',
    name: 'House of the Rising Sun',
    mode: 'minor',
    key: 9,
    meter: SIX_EIGHT,
    bars: parseBars(
      `i | ♭III | IV | ♭VI | i | ♭III | V | V
      | i | ♭III | IV | ♭VI | i | V | i | i`,
    ),
  },
]

export function getSong(id: string): Song {
  const found = SONGS.find((song) => song.id === id)
  if (!found) throw new Error(`Unknown song: ${id}`)
  return found
}

// The song counted another way, where a bar stays as long: three quarters are six
// eighths. Null where it doesn't.
export function songInMeter(song: Song, meter: Meter): Song | null {
  const times = meter.unit / song.meter.unit
  if (song.meter.counts * times !== meter.counts) return null
  return {
    ...song,
    meter,
    ...(song.tune && {
      tune: song.tune.map((note) => ({
        ...note,
        start: note.start * times,
        length: note.length * times,
      })),
    }),
  }
}

// The tune moved to another key by the shorter way, so it stays in the range
// it was written for.
export function tuneInKey(song: Song, key: PitchClass): TuneNote[] {
  const shift = ((((key - song.key + 6) % 12) + 12) % 12) - 6
  return (song.tune ?? []).map((note) => ({ ...note, midi: note.midi + shift }))
}
