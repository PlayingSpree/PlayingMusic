import { pitchClass, type PitchClass } from './notes'
import type { ChordInterval } from './chordTypes'

// Scale types are data, beside the chord types (PIANO.md §3.6): id, display
// name, family (a scale, or an arpeggio — a chord played as a run), relative
// major (whose key signature the scale is written under, §3.6 Spelling),
// intervals with their degrees (as chord intervals carry, §3.2) and the
// fingering per root, or null where there is no agreed one.
//
// Fingering is shown, never judged. Each row is the standard ABRSM fingering
// (Piano Scales & Arpeggios, 2021 syllabus) for one octave ascending from
// the tonic, [right hand, left hand], indexed by root pitch class. Longer
// runs follow the usual crossing pattern — see scaleFingering below. Minor
// forms that finger differently from the natural minor have their own rows
// rather than overrides, so each table can be read against the book as is.
type FingeringRow = readonly [rh: string, lh: string]

const MAJOR_FINGERING: readonly FingeringRow[] = [
  ['12312345', '54321321'], // C
  ['23123412', '32143213'], // D♭
  ['12312345', '54321321'], // D
  ['31234123', '32143213'], // E♭
  ['12312345', '54321321'], // E
  ['12341234', '54321321'], // F
  ['23412312', '43213214'], // F♯
  ['12312345', '54321321'], // G
  ['34123123', '32143213'], // A♭
  ['12312345', '54321321'], // A
  ['41231234', '32143213'], // B♭
  ['12312345', '43214321'], // B
]

const NATURAL_MINOR_FINGERING: readonly FingeringRow[] = [
  ['12312345', '54321321'], // C
  ['34123123', '32143213'], // C♯
  ['12312345', '54321321'], // D
  ['31234123', '21432132'], // E♭
  ['12312345', '54321321'], // E
  ['12341234', '54321321'], // F
  ['34123123', '43213214'], // F♯
  ['12312345', '54321321'], // G
  ['34123123', '32132143'], // G♯ — F♯ is black, so the LH thumb takes E
  ['12312345', '54321321'], // A
  ['21231234', '21321432'], // B♭
  ['12312345', '43214321'], // B
]

const HARMONIC_MINOR_FINGERING: readonly FingeringRow[] = [
  ['12312345', '54321321'], // C
  ['34123123', '32143213'], // C♯
  ['12312345', '54321321'], // D
  ['31234123', '21432132'], // E♭
  ['12312345', '54321321'], // E
  ['12341234', '54321321'], // F
  ['34123123', '43213214'], // F♯
  ['12312345', '54321321'], // G
  ['34123123', '32143213'], // G♯ — F𝄪 is white, the LH thumb takes it
  ['12312345', '54321321'], // A
  ['21231234', '21321432'], // B♭
  ['12312345', '43214321'], // B
]

const MELODIC_MINOR_FINGERING: readonly FingeringRow[] = [
  ['12312345', '54321321'], // C
  ['23123412', '32143213'], // C♯ — raised A♯ is black, RH thumb takes B♯
  ['12312345', '54321321'], // D
  ['31234123', '21432132'], // E♭
  ['12312345', '54321321'], // E
  ['12341234', '54321321'], // F
  ['23123412', '43213214'], // F♯ — raised D♯ is black, RH thumb takes E♯
  ['12312345', '54321321'], // G
  ['34123123', '32143213'], // G♯
  ['12312345', '54321321'], // A
  ['21231234', '21321432'], // B♭
  ['12312345', '43214321'], // B
]

// Arpeggio rows are two octaves ascending, as the chart prints them (Joy
// Morin, Scale & Arpeggio Fingerings for Piano, colorinmypiano.com — B♭
// major takes its first fingering, not the alternative). A run of leaps
// crosses where the stepwise rule in scaleFingering can't work it out, so
// the inner root's finger is read off the row rather than derived (§3.6).
const MAJOR_ARPEGGIO_FINGERING: readonly FingeringRow[] = [
  ['1231235', '5421421'], // C
  ['2124124', '2142142'], // D♭
  ['1231235', '5321321'], // D
  ['2124124', '2142142'], // E♭
  ['1231235', '5321321'], // E
  ['1231235', '5421421'], // F
  ['1231235', '5321321'], // F♯ — no white key, so the thumbs take F♯
  ['1231235', '5421421'], // G
  ['2124124', '2142142'], // A♭
  ['1231235', '5321321'], // A
  ['2124124', '2142142'], // B♭
  ['1231235', '5321321'], // B
]

const MINOR_ARPEGGIO_FINGERING: readonly FingeringRow[] = [
  ['1231235', '5421421'], // C
  ['2124124', '2142142'], // C♯
  ['1231235', '5421421'], // D
  ['1231235', '5421421'], // E♭ — no white key, so the thumbs take E♭
  ['1231235', '5421421'], // E
  ['1231235', '5421421'], // F
  ['2124124', '2142142'], // F♯
  ['1231235', '5421421'], // G
  ['2124124', '2142142'], // G♯
  ['1231235', '5421421'], // A
  ['2312312', '3213212'], // B♭
  ['1231235', '5421421'], // B
]

// Seventh arpeggios, two octaves too (Fergus Black, Guide to Playing Dominant
// / Diminished Seventh Arpeggios for ABRSM Grade 8, 2011, black-key roots as
// he prints them for multiple octaves). He gives white-key roots one pattern,
// Hanon's (nos. 42 and 43).
const WHITE_SEVENTH: FingeringRow = ['123412345', '543214321']

const DOMINANT_SEVENTH_FINGERING: readonly FingeringRow[] = [
  WHITE_SEVENTH, // C
  ['412341234', '432143214'], // C♯
  WHITE_SEVENTH, // D
  ['412341234', '214321432'], // E♭
  WHITE_SEVENTH, // E
  WHITE_SEVENTH, // F
  ['234123412', '432143214'], // F♯
  WHITE_SEVENTH, // G
  ['412341234', '214321432'], // A♭
  WHITE_SEVENTH, // A
  ['412341234', '321432143'], // B♭
  WHITE_SEVENTH, // B
]

const DIMINISHED_SEVENTH_FINGERING: readonly FingeringRow[] = [
  WHITE_SEVENTH, // C
  ['412341234', '321432143'], // C♯
  WHITE_SEVENTH, // D
  ['341234123', '432143214'], // D♯
  WHITE_SEVENTH, // E
  WHITE_SEVENTH, // F
  ['412341234', '321432143'], // F♯
  WHITE_SEVENTH, // G
  ['412341234', '432143214'], // G♯
  WHITE_SEVENTH, // A
  ['341234123', '432143214'], // A♯
  WHITE_SEVENTH, // B
]

// Where a scale's relative major stands above its root, as [semitones,
// degree]: the major key whose signature it is written under. A mode's is the
// scale it is a mode of; a pentatonic or blues scale has its major or minor
// scale's; a seventh chord has that of the key it belongs to, a diminished
// seventh being the one on the raised 7th of a harmonic minor.
const OWN = [0, 1] as const
const MINOR = [3, 3] as const

// [semitones from root, scale degree] per note, as in chordTypes.ts, plus the
// other degree a note may be written as.
type IntervalRow = readonly [number, number, number?]

const TABLE = [
  [
    'major',
    'major',
    'scale',
    OWN,
    [
      [0, 1],
      [2, 2],
      [4, 3],
      [5, 4],
      [7, 5],
      [9, 6],
      [11, 7],
    ],
    MAJOR_FINGERING,
  ],
  [
    'natural-minor',
    'natural minor',
    'scale',
    MINOR,
    [
      [0, 1],
      [2, 2],
      [3, 3],
      [5, 4],
      [7, 5],
      [8, 6],
      [10, 7],
    ],
    NATURAL_MINOR_FINGERING,
  ],
  [
    'harmonic-minor',
    'harmonic minor',
    'scale',
    MINOR,
    [
      [0, 1],
      [2, 2],
      [3, 3],
      [5, 4],
      [7, 5],
      [8, 6],
      [11, 7],
    ],
    HARMONIC_MINOR_FINGERING,
  ],
  // Ascending form only: the descending form is the natural minor, and a
  // scale that changes on the way down is a technique drill (§3.6).
  [
    'melodic-minor',
    'melodic minor',
    'scale',
    MINOR,
    [
      [0, 1],
      [2, 2],
      [3, 3],
      [5, 4],
      [7, 5],
      [9, 6],
      [11, 7],
    ],
    MELODIC_MINOR_FINGERING,
  ],
  [
    'major-arpeggio',
    'major arpeggio',
    'arpeggio',
    OWN,
    [
      [0, 1],
      [4, 3],
      [7, 5],
    ],
    MAJOR_ARPEGGIO_FINGERING,
  ],
  [
    'minor-arpeggio',
    'minor arpeggio',
    'arpeggio',
    MINOR,
    [
      [0, 1],
      [3, 3],
      [7, 5],
    ],
    MINOR_ARPEGGIO_FINGERING,
  ],
  // Published fingerings of the scales below disagree, and those of the maj7,
  // min7 and m7b5 arpeggios leave keys out, so none is given (§3.6).
  [
    'major-pentatonic',
    'major pentatonic',
    'scale',
    OWN,
    [
      [0, 1],
      [2, 2],
      [4, 3],
      [7, 5],
      [9, 6],
    ],
    null,
  ],
  [
    'minor-pentatonic',
    'minor pentatonic',
    'scale',
    MINOR,
    [
      [0, 1],
      [3, 3],
      [5, 4],
      [7, 5],
      [10, 7],
    ],
    null,
  ],
  // The blue note is a ♭5 or a ♯4 (§3.6 Spelling).
  [
    'blues',
    'blues',
    'scale',
    MINOR,
    [
      [0, 1],
      [3, 3],
      [5, 4],
      [6, 5, 4],
      [7, 5],
      [10, 7],
    ],
    null,
  ],
  [
    'dorian',
    'Dorian',
    'scale',
    [10, 7],
    [
      [0, 1],
      [2, 2],
      [3, 3],
      [5, 4],
      [7, 5],
      [9, 6],
      [10, 7],
    ],
    null,
  ],
  [
    'phrygian',
    'Phrygian',
    'scale',
    [8, 6],
    [
      [0, 1],
      [1, 2],
      [3, 3],
      [5, 4],
      [7, 5],
      [8, 6],
      [10, 7],
    ],
    null,
  ],
  [
    'lydian',
    'Lydian',
    'scale',
    [7, 5],
    [
      [0, 1],
      [2, 2],
      [4, 3],
      [6, 4],
      [7, 5],
      [9, 6],
      [11, 7],
    ],
    null,
  ],
  [
    'mixolydian',
    'Mixolydian',
    'scale',
    [5, 4],
    [
      [0, 1],
      [2, 2],
      [4, 3],
      [5, 4],
      [7, 5],
      [9, 6],
      [10, 7],
    ],
    null,
  ],
  [
    'locrian',
    'Locrian',
    'scale',
    [1, 2],
    [
      [0, 1],
      [1, 2],
      [3, 3],
      [5, 4],
      [6, 5],
      [8, 6],
      [10, 7],
    ],
    null,
  ],
  [
    'maj7-arpeggio',
    'maj7 arpeggio',
    'arpeggio',
    OWN,
    [
      [0, 1],
      [4, 3],
      [7, 5],
      [11, 7],
    ],
    null,
  ],
  [
    'dom7-arpeggio',
    'dom7 arpeggio',
    'arpeggio',
    [5, 4],
    [
      [0, 1],
      [4, 3],
      [7, 5],
      [10, 7],
    ],
    DOMINANT_SEVENTH_FINGERING,
  ],
  [
    'min7-arpeggio',
    'min7 arpeggio',
    'arpeggio',
    MINOR,
    [
      [0, 1],
      [3, 3],
      [7, 5],
      [10, 7],
    ],
    null,
  ],
  [
    'm7b5-arpeggio',
    'm7b5 arpeggio',
    'arpeggio',
    [1, 2],
    [
      [0, 1],
      [3, 3],
      [6, 5],
      [10, 7],
    ],
    null,
  ],
  [
    'dim7-arpeggio',
    'dim7 arpeggio',
    'arpeggio',
    [4, 4],
    [
      [0, 1],
      [3, 3],
      [6, 5],
      [9, 7],
    ],
    DIMINISHED_SEVENTH_FINGERING,
  ],
] as const

export type ScaleTypeId = (typeof TABLE)[number][0]

export type Hand = 'rh' | 'lh'

// Ascending, tonic to tonic: one octave for a scale, two for an arpeggio.
export interface ScaleFingering {
  rh: readonly number[]
  lh: readonly number[]
}

// An arpeggio has no block shape and fingers from its two-octave row (§3.6).
export type ScaleFamily = 'scale' | 'arpeggio'

// `orDegree` is a second degree the note may be written as, where music uses
// both: the blues scale's ♭5 is also its ♯4.
export interface ScaleInterval extends ChordInterval {
  orDegree?: number
}

export interface ScaleType {
  id: ScaleTypeId
  name: string
  family: ScaleFamily
  relativeMajor: ChordInterval
  intervals: readonly ScaleInterval[]
  // Indexed by root pitch class; null where no fingering is agreed on.
  fingering: readonly ScaleFingering[] | null
}

const digits = (fingers: string): number[] => [...fingers].map(Number)

export const SCALE_TYPES: readonly ScaleType[] = TABLE.map(
  ([id, name, family, [semitones, degree], intervals, fingering]) => ({
    id,
    name,
    family,
    relativeMajor: { semitones, degree },
    intervals: intervals.map(
      ([semitones, degree, orDegree]: IntervalRow): ScaleInterval =>
        orDegree === undefined
          ? { semitones, degree }
          : { semitones, degree, orDegree },
    ),
    fingering:
      fingering?.map(([rh, lh]) => ({ rh: digits(rh), lh: digits(lh) })) ??
      null,
  }),
)

const BY_ID = new Map(SCALE_TYPES.map((type) => [type.id, type]))

export function getScaleType(id: ScaleTypeId): ScaleType {
  const type = BY_ID.get(id)
  if (!type) throw new Error(`Unknown scale type: ${id}`)
  return type
}

export function isScaleTypeId(id: string): id is ScaleTypeId {
  return BY_ID.has(id as ScaleTypeId)
}

// A scale is a root plus a type, exactly as a chord is (§3.6).
export interface Scale {
  root: PitchClass
  type: ScaleType
}

export function scalePitchClasses(scale: Scale): PitchClass[] {
  return scale.type.intervals.map((i) => pitchClass(scale.root + i.semitones))
}

// The ascending fingering for an `octaves`-long run, one finger per note
// (octaves × degrees + 1), or none at all for a type without one. The book's
// one-octave row starts and ends where a hand can start and stop; a longer
// run instead crosses at each inner tonic, which takes whichever finger
// continues the pattern between the 7th degree before it and the 2nd degree
// after it. Ascending, the RH's fingers climb
// until the thumb passes under and the LH's fall until a finger crosses
// over the thumb, so that finger is one step on from the 7th's when the
// thumb is the tonic's neighbour on the crossing side (B♭ minor RH: A♭ 3,
// B♭ 4, C 1), else one step back from the 2nd's (C major RH: B 4, C 1, D 2).
// An arpeggio's two-octave row already holds its inner root's finger: one
// octave drops the middle octave and three repeat it (C major RH: 1 2 3 5,
// 1 2 3 1 2 3 5, 1 2 3 1 2 3 1 2 3 5). Descending plays the same fingers in
// reverse.
export function scaleFingering(
  scale: Scale,
  hand: Hand,
  octaves: number,
): number[] {
  if (scale.type.fingering === null) return []
  const row = scale.type.fingering[pitchClass(scale.root)]
  if (!row) throw new Error(`No fingering for root ${scale.root}`)
  const f = row[hand]
  if (scale.type.family === 'arpeggio') {
    const degrees = scale.type.intervals.length
    const end = f[2 * degrees]
    if (end === undefined) return []
    const fingers = f.slice(0, degrees)
    for (let octave = 1; octave < octaves; octave++) {
      fingers.push(...f.slice(degrees, 2 * degrees))
    }
    fingers.push(end)
    return fingers
  }
  const first = f[0]
  const second = f[1]
  const last = f[f.length - 1]
  const seventh = f[f.length - 2]
  if (
    first === undefined ||
    second === undefined ||
    last === undefined ||
    seventh === undefined
  ) {
    return []
  }
  const inner = f.slice(1, -1)
  const innerTonic =
    hand === 'rh'
      ? second === 1
        ? seventh + 1
        : second - 1
      : seventh === 1
        ? second + 1
        : seventh - 1
  const fingers = [first, ...inner]
  for (let octave = 1; octave < octaves; octave++) {
    fingers.push(innerTonic, ...inner)
  }
  fingers.push(last)
  return fingers
}

// The keys of a run the thumb plays, for the keyboard's thumb marks (§6.6).
// `notes` is the run as played, up and possibly back down; only its ascending
// part needs reading, since the descent revisits the same keys with the same
// fingers in reverse.
export function scaleThumbNotes(
  scale: Scale,
  hand: Hand,
  octaves: number,
  notes: readonly number[],
): Set<number> {
  const thumbs = new Set<number>()
  scaleFingering(scale, hand, octaves).forEach((finger, i) => {
    const note = notes[i]
    if (finger === 1 && note !== undefined) thumbs.add(note)
  })
  return thumbs
}
