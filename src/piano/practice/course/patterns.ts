import type { ChordInterval, Hand, Meter } from '../../theory'

// The course's rhythm patterns as data: which hand plays which part of the
// chord on which count. Read from the workbook's pages; `page` says which.

// One note, counted from the chord's root. Third and fifth are the chord's own;
// the others are fixed, whatever the chord: the second and sixth of a major
// scale, the fourth, and the flat seventh.
export type Tone =
  'root' | 'second' | 'third' | 'fourth' | 'fifth' | 'sixth' | 'flatSeventh'

export const FIXED_TONES = {
  second: { semitones: 2, degree: 2 },
  fourth: { semitones: 5, degree: 4 },
  sixth: { semitones: 9, degree: 6 },
  flatSeventh: { semitones: 10, degree: 7 },
} as const satisfies Partial<Record<Tone, ChordInterval>>

export interface PatternTone {
  tone: Tone
  // Counted from the bass's low root: 0 is that octave, 1 the one above, -1 the
  // one below. Where the page has it, for sounding and showing the pattern.
  octave: number
}

// Of the shape held, whatever its inversion: all of it, its lowest note, or the
// rest of it.
export type ShapePart = 'chord' | 'lowest' | 'upper'

// Tones listed together are played together.
export type Play = ShapePart | readonly PatternTone[]

export interface PatternNote {
  at: number // counts from the pattern's start; 0 is count 1
  hand: Hand
  play: Play
  or?: ShapePart // just as right
  optional?: true // right with it or without
  rolled?: true // may be played from the bottom up instead of together
  asWritten?: true // the tones in this order from the bottom, no inversion
  // Belongs to the chord of the bar that follows, which it leads into. Before
  // the first bar it is the pickup.
  leadsIn?: true
}

export interface Rhythm {
  name: string
  section: number
  page: number
  meter: Meter
  // How many bars before it repeats. A new chord always starts it over.
  bars: number
  notes: readonly PatternNote[]
  // Whether chords may change inside a bar. If so the left hand plays the new
  // root there, in place of what it had.
  changes: 'bar' | 'anywhere'
  // What the right hand plays on any chord change but the first chord, in
  // place of what it had.
  onChange?: Pick<PatternNote, 'play' | 'or'>
  // Played once per chord instead of every bar.
  once?: true
  // From this count on, any other notes are welcome: the chord's, or the key's
  // with the chord's.
  free?: { from: number; tones: 'chord' | 'key' }
}

const FOUR_FOUR: Meter = { counts: 4, unit: 4 }
const THREE_FOUR: Meter = { counts: 3, unit: 4 }
const FIVE_FOUR: Meter = { counts: 5, unit: 4 }
const SIX_EIGHT: Meter = { counts: 6, unit: 8 }
const TWELVE_EIGHT: Meter = { counts: 12, unit: 8 }

// Counts as the workbook says them: '1 2& 3 4&', & half a count later, a a
// quarter. After 2: they are in the second bar.
type Line = readonly [
  counts: string,
  play: Play,
  more?: Omit<PatternNote, 'at' | 'hand' | 'play'>,
]

const AFTER_COUNT: Record<string, number> = {
  '': 0,
  a: 0.25,
  '&': 0.5,
  '&a': 0.75,
}

export function countAt(count: string, meter: Meter): number {
  const [, bar = '1', whole, after = ''] =
    /^(?:(\d):)?(\d+)(&a|&|a)?$/.exec(count) ?? []
  const late = AFTER_COUNT[after]
  if (whole === undefined || late === undefined) {
    throw new Error(`Not a count: ${count}`)
  }
  return (Number(bar) - 1) * meter.counts + Number(whole) - 1 + late
}

type RhythmLines = Omit<Rhythm, 'notes' | 'section' | 'bars'> & {
  section?: number
  bars?: number
  right?: readonly Line[]
  left: readonly Line[]
}

function rhythm({ right = [], left, ...rest }: RhythmLines): Rhythm {
  const notes = (hand: Hand, lines: readonly Line[]): PatternNote[] =>
    lines.flatMap(([counts, play, more]) =>
      counts.split(' ').map((count) => ({
        at: countAt(count, rest.meter),
        hand,
        play,
        ...more,
      })),
    )
  return {
    section: 1,
    bars: 1,
    ...rest,
    notes: [...notes('rh', right), ...notes('lh', left)].sort(
      (a, b) => a.at - b.at,
    ),
  }
}

const tone =
  (name: Tone) =>
  (octave = 0): PatternTone => ({ tone: name, octave })
const root = tone('root')
const second = tone('second')
const third = tone('third')
const fourth = tone('fourth')
const fifth = tone('fifth')
const sixth = tone('sixth')
const flatSeventh = tone('flatSeventh')

const LOW_ROOT = [root()]
const HIGH_ROOT = [root(1)]
const FIFTH = [fifth()]
const FIFTH_BELOW = [fifth(-1)]

const EIGHT_HALF_BEATS = '1 1& 2 2& 3 3& 4 4&'
const OFF_BEATS = '1& 2& 3& 4&'

const TWIST_LEFT: readonly Line[] = [
  ['1', LOW_ROOT],
  ['2&', [third()]],
  ['4', FIFTH],
]
const MORE_SIX_EIGHT_RIGHT: readonly Line[] = [
  ['1 4', 'chord'],
  ['2 3 5 6', 'lowest'],
]
const TRIAD_LEFT: readonly Line[] = [
  ['1', LOW_ROOT],
  ['2 4', [third()]],
  ['3', FIFTH],
]
const BOOGIE_LEFT: readonly Line[] = [
  ['1', LOW_ROOT],
  ['2', [third()]],
  ['3', FIFTH],
  ['4', [sixth()]],
]
const EXTENDED_LEFT: readonly Line[] = [
  ...BOOGIE_LEFT,
  ['2:1', [flatSeventh()]],
  ['2:2', [sixth()]],
  ['2:3', FIFTH],
  ['2:4', [third()]],
]
const TWO_BARS_OFF_BEATS = '1& 2& 3& 4& 2:1& 2:2& 2:3& 2:4&'
const TWO_BARS_HALF_BEATS =
  '1 1& 2 2& 3 3& 4 4& 2:1 2:1& 2:2 2:2& 2:3 2:3& 2:4 2:4&'

const ROOT_WITH_FIFTH = [root(), fifth()]
const ROOT_WITH_SIXTH = [root(), sixth()]

// Ids are what a saved lesson will point at: never rename one.
export const RHYTHMS = {
  // Section 1, the rhythms and their other versions.
  'left-note-right-chord': rhythm({
    name: 'Left note, right chord',
    page: 24,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [['2 4', 'chord']],
    left: [['1 3', LOW_ROOT]],
  }),
  'straight-beat': rhythm({
    name: 'Straight beat',
    page: 47,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [['1 2 3 4', 'chord']],
    left: [['1', LOW_ROOT]],
  }),
  'straight-beat-held': rhythm({
    name: 'Held',
    page: 51,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [['1 3', 'chord']],
    left: [['1 3', LOW_ROOT]],
  }),
  'straight-beat-eighths': rhythm({
    name: 'Half beats',
    page: 51,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [[EIGHT_HALF_BEATS, 'chord']],
    left: [['1', LOW_ROOT]],
  }),
  'half-beat-bounce': rhythm({
    name: 'Half beat bounce',
    page: 77,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [['1 2 3 4', 'chord']],
    left: [['1 2& 3 4&', LOW_ROOT]],
  }),
  'oom-pah': rhythm({
    name: 'Oom pah',
    page: 98,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [['1 2 3 4', 'chord']],
    left: [
      ['1', LOW_ROOT],
      ['3', FIFTH_BELOW],
    ],
  }),
  'oom-pah-2': rhythm({
    name: 'Oom pah 2',
    page: 103,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [['2 4', 'chord']],
    left: [
      ['1', LOW_ROOT],
      ['3', FIFTH_BELOW],
    ],
  }),
  'oom-pah-pah': rhythm({
    name: 'Oom pah pah',
    page: 152,
    meter: THREE_FOUR,
    bars: 2,
    changes: 'anywhere',
    right: [['2 3 2:2 2:3', 'chord']],
    left: [
      ['1', LOW_ROOT],
      ['2:1', FIFTH_BELOW],
    ],
  }),
  'six-eight-split': rhythm({
    name: '6/8 split',
    page: 165,
    meter: SIX_EIGHT,
    changes: 'bar',
    right: [
      ['3 5', 'lowest'],
      ['4', 'upper'],
    ],
    left: [
      ['1', LOW_ROOT],
      ['2 6', FIFTH],
    ],
  }),
  'six-eight-split-light': rhythm({
    name: 'Lighter',
    page: 170,
    meter: SIX_EIGHT,
    changes: 'bar',
    right: [['4', [third(1)]]],
    left: [
      ['1', LOW_ROOT],
      ['2 6', FIFTH],
      ['3 5', HIGH_ROOT],
    ],
  }),
  'split-chord': rhythm({
    name: 'Split chord',
    page: 203,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    onChange: { play: 'chord', or: 'upper' },
    right: [
      ['1', 'chord'],
      [OFF_BEATS, 'lowest'],
      ['2 3 4', 'upper'],
    ],
    left: [['1', LOW_ROOT]],
  }),
  'left-note-split-chord': rhythm({
    name: 'Left note, right split chord',
    page: 213,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [
      [OFF_BEATS, 'lowest'],
      ['2 4', 'upper'],
    ],
    left: [['1 3', LOW_ROOT]],
  }),
  'left-note-split-chord-slow': rhythm({
    name: 'Left note, right split chord, one per bar',
    page: 214,
    meter: FOUR_FOUR,
    changes: 'bar',
    right: [
      ['2 4', 'lowest'],
      ['3', 'upper'],
    ],
    left: [['1', LOW_ROOT]],
  }),
  'country-shuffle': rhythm({
    name: '12/8 country shuffle',
    page: 237,
    meter: TWELVE_EIGHT,
    changes: 'anywhere',
    right: [
      ['3 6 9 12', 'lowest'],
      ['4 10', 'upper'],
    ],
    left: [
      ['1', LOW_ROOT],
      ['7', FIFTH_BELOW],
    ],
  }),
  'country-straight': rhythm({
    name: 'In 4/4',
    page: 241,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [
      [OFF_BEATS, 'lowest'],
      ['2 4', 'upper'],
    ],
    left: [
      ['1', LOW_ROOT],
      ['3', FIFTH_BELOW],
    ],
  }),
  'country-three-four': rhythm({
    name: 'In 3/4',
    page: 243,
    meter: THREE_FOUR,
    bars: 2,
    changes: 'bar',
    right: [
      ['2 2:2', 'lowest'],
      ['3 2:3', 'upper'],
    ],
    left: [
      ['1', LOW_ROOT],
      ['2:1', FIFTH_BELOW],
    ],
  }),
  twist: rhythm({
    name: 'Twist',
    page: 246,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [[EIGHT_HALF_BEATS, 'chord']],
    left: TWIST_LEFT,
  }),
  'static-broken-chord': rhythm({
    name: 'Static broken chord',
    page: 268,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    once: true,
    free: { from: 0, tones: 'chord' },
    right: [['1', 'chord', { rolled: true }]],
    left: [['1', LOW_ROOT]],
  }),
  'static-broken-chord-1-5-1': rhythm({
    name: 'With 1-5-1 in the left hand',
    page: 276,
    meter: FOUR_FOUR,
    changes: 'bar',
    once: true,
    free: { from: 0, tones: 'chord' },
    right: [['1', 'chord', { rolled: true }]],
    left: [
      ['1', LOW_ROOT],
      ['1&', FIFTH],
      ['2', HIGH_ROOT],
    ],
  }),
  'three-beat-bounce': rhythm({
    name: '3 beat bounce',
    page: 285,
    meter: THREE_FOUR,
    changes: 'anywhere',
    right: [['1 2 3', 'chord']],
    left: [['1 2& 3&', LOW_ROOT]],
  }),
  'three-beat-bounce-light': rhythm({
    name: 'Light',
    page: 286,
    meter: THREE_FOUR,
    changes: 'anywhere',
    right: [
      ['1', 'chord'],
      ['2 3', 'lowest'],
    ],
    left: [['1 2& 3&', LOW_ROOT]],
  }),
  'three-beat-bounce-slow': rhythm({
    name: 'For slow songs',
    page: 287,
    meter: THREE_FOUR,
    changes: 'anywhere',
    right: [['1 2 3', 'chord']],
    left: [['1 3&', LOW_ROOT]],
  }),
  'bossa-nova-bounce': rhythm({
    name: 'Bossa nova bounce',
    page: 300,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [['1 2& 4', 'chord']],
    left: [['1 3& 4&', LOW_ROOT]],
  }),
  'twist-2': rhythm({
    name: 'Twist 2',
    page: 315,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [
      ['1&', 'chord', { rolled: true }],
      ['3&', 'chord'],
      ['4&', 'chord', { or: 'lowest' }],
    ],
    left: TWIST_LEFT,
  }),
  reggae: rhythm({
    name: 'Reggae',
    page: 327,
    meter: FOUR_FOUR,
    changes: 'anywhere',
    right: [[OFF_BEATS, 'chord']],
    left: [['1 2a 3 4a', LOW_ROOT]],
  }),
  'reggae-half': rhythm({
    name: 'Half per bar',
    page: 329,
    meter: FOUR_FOUR,
    changes: 'bar',
    right: [['2 4', 'chord']],
    left: [['1 3&', LOW_ROOT]],
  }),
  'reggae-double': rhythm({
    name: 'Double',
    page: 330,
    meter: FOUR_FOUR,
    changes: 'bar',
    right: [['1& 1&a 2& 2&a 3& 3&a 4& 4&a', 'chord']],
    left: [['1a 2a 3a 4a', LOW_ROOT]],
  }),
  'reggae-double-half': rhythm({
    name: 'Double, half per bar',
    page: 330,
    meter: FOUR_FOUR,
    changes: 'bar',
    right: [['2 2& 4 4&', 'chord']],
    left: [['1& 3&', LOW_ROOT]],
  }),
  'more-six-eight': rhythm({
    name: 'More 6/8',
    page: 336,
    meter: SIX_EIGHT,
    changes: 'anywhere',
    right: [
      ['1 4', 'chord'],
      ['2 5', 'lowest'],
    ],
    left: [
      ['1 3 6', LOW_ROOT],
      ['4', LOW_ROOT, { optional: true }],
    ],
  }),
  'more-six-eight-2': rhythm({
    name: 'Second version',
    page: 341,
    meter: SIX_EIGHT,
    changes: 'bar',
    right: [
      ['1 4', 'chord'],
      ['2 3 5', 'lowest'],
    ],
    left: [['1 2& 6', LOW_ROOT]],
  }),
  'more-six-eight-3': rhythm({
    name: 'Third version',
    page: 344,
    meter: SIX_EIGHT,
    changes: 'bar',
    right: MORE_SIX_EIGHT_RIGHT,
    left: [['1 2& 5&', LOW_ROOT]],
  }),
  'more-six-eight-4': rhythm({
    name: 'Fourth version',
    page: 344,
    meter: SIX_EIGHT,
    changes: 'bar',
    right: MORE_SIX_EIGHT_RIGHT,
    left: [['1 2& 3& 4 5& 6&', LOW_ROOT]],
  }),
  'more-six-eight-5': rhythm({
    name: 'Fifth version',
    page: 345,
    meter: SIX_EIGHT,
    changes: 'bar',
    right: [
      ['1 4', 'chord'],
      ['6', 'lowest'],
    ],
    left: [['1 5', LOW_ROOT]],
  }),

  // Section 1, the melodic interludes: single notes, right in any octave.
  'broken-chord-ballad': rhythm({
    name: 'Broken chord ballad',
    page: 70,
    meter: FIVE_FOUR,
    changes: 'bar',
    right: [
      ['1&', [root(1)]],
      ['2', [third(1)]],
      ['2&', [fifth(1)]],
      ['4&', [root(3)]],
      ['5', [third(3)]],
      ['5&', [fifth(3)]],
    ],
    left: [
      ['1', LOW_ROOT],
      ['3', [root(2)]],
      ['3&', [third(2)]],
      ['4', [fifth(2)]],
    ],
  }),
  '1-5-123': rhythm({
    name: '1-5-123',
    page: 91,
    meter: FOUR_FOUR,
    changes: 'bar',
    right: [
      ['2& 3&', [second(1)]],
      ['3', [third(1)]],
    ],
    left: [
      ['1', LOW_ROOT],
      ['1& 4&', FIFTH],
      ['2 4', HIGH_ROOT],
    ],
  }),
  '1-5-123-5-1': rhythm({
    name: '1-5-123-5-1',
    page: 114,
    meter: TWELVE_EIGHT,
    changes: 'bar',
    right: [
      ['4', [second(1)]],
      ['5 9', [third(1)]],
      ['6 8', [fifth(1)]],
      ['7', [root(2)]],
    ],
    left: [
      ['1', LOW_ROOT],
      ['2 12', FIFTH],
      ['3 11', HIGH_ROOT],
      ['10', [second(1)]],
    ],
  }),
  '1-5-1-3-5': rhythm({
    name: '1-5-1-3-5',
    page: 145,
    meter: FOUR_FOUR,
    changes: 'bar',
    right: [
      ['2& 3&', [third(1)]],
      ['3', [fifth(1)]],
    ],
    left: [
      ['1', LOW_ROOT],
      ['1& 4&', FIFTH],
      ['2 4', HIGH_ROOT],
    ],
  }),
  'broken-chord-two-octaves': rhythm({
    name: 'Broken chords, two octaves',
    page: 221,
    meter: SIX_EIGHT,
    changes: 'bar',
    right: [
      ['4', [root(1)]],
      ['5', [third(1)]],
      ['6', [fifth(1)]],
    ],
    left: [
      ['1', LOW_ROOT],
      ['2', [third()]],
      ['3', FIFTH],
    ],
  }),
  'broken-chord-four-octaves': rhythm({
    name: 'Broken chords, four octaves',
    page: 223,
    meter: SIX_EIGHT,
    bars: 2,
    changes: 'bar',
    right: [
      ['4', [root(1)]],
      ['5', [third(1)]],
      ['6', [fifth(1)]],
      ['2:4', [root(3)]],
      ['2:5', [third(3)]],
      ['2:6', [fifth(3)]],
    ],
    left: [
      ['1', LOW_ROOT],
      ['2', [third()]],
      ['3', FIFTH],
      ['2:1', [root(2)]],
      ['2:2', [third(2)]],
      ['2:3', [fifth(2)]],
    ],
  }),
  '1-5-123-six-eight': rhythm({
    name: '1-5-123, going up only',
    page: 224,
    meter: SIX_EIGHT,
    changes: 'bar',
    right: [
      ['4', [second(1)]],
      ['5', [third(1)]],
    ],
    left: [
      ['1', LOW_ROOT],
      ['2', FIFTH],
      ['3', HIGH_ROOT],
    ],
  }),
  'left-hand-split': rhythm({
    name: 'Split chord in the left hand',
    page: 226,
    meter: THREE_FOUR,
    changes: 'bar',
    free: { from: 0, tones: 'key' },
    left: [
      ['1', LOW_ROOT],
      ['2 3', [third(), fifth()]],
    ],
  }),
  'left-hand-1-5-123': rhythm({
    name: '1-5-123 in the left hand',
    page: 229,
    meter: THREE_FOUR,
    changes: 'bar',
    free: { from: 0, tones: 'key' },
    left: [
      ['1', LOW_ROOT],
      ['1&', FIFTH],
      ['2', HIGH_ROOT],
      ['2&', [second(1)]],
      ['3', [third(1)]],
    ],
  }),
  'left-hand-split-held': rhythm({
    name: 'Split chord in the left hand, held',
    page: 232,
    meter: THREE_FOUR,
    changes: 'bar',
    free: { from: 0, tones: 'key' },
    left: [
      ['1', LOW_ROOT],
      ['2', [third(), fifth()]],
    ],
  }),
  // Up the 1-5-123, then the right hand is free. The second bar's left hand is
  // the page's suggestion, not a must.
  'improvising-1-5-123': rhythm({
    name: 'Improvising over 1-5-123',
    page: 277,
    meter: FOUR_FOUR,
    bars: 2,
    changes: 'bar',
    free: { from: 2.5, tones: 'key' },
    right: [
      ['2&', [second(1)]],
      ['3', [third(1)]],
    ],
    left: [
      ['1', LOW_ROOT],
      ['1&', FIFTH],
      ['2', HIGH_ROOT],
      ['2:1', LOW_ROOT, { optional: true }],
      ['2:1&', FIFTH, { optional: true }],
    ],
  }),
  '1-5-123-three-four': rhythm({
    name: '1-5-123 in 3/4',
    page: 295,
    meter: THREE_FOUR,
    changes: 'bar',
    right: [
      ['2&', [second(1)]],
      ['3', [third(1)]],
    ],
    left: [
      ['1', LOW_ROOT],
      ['1&', FIFTH],
      ['2', HIGH_ROOT],
    ],
  }),

  // Section 2, blues.
  'triad-blues': rhythm({
    name: 'Basic triad blues',
    section: 2,
    page: 6,
    meter: FOUR_FOUR,
    changes: 'bar',
    right: [['1', 'chord']],
    left: TRIAD_LEFT,
  }),
  'triad-blues-alternate': rhythm({
    name: 'Triad blues with alternate chords',
    section: 2,
    page: 11,
    meter: FOUR_FOUR,
    changes: 'bar',
    right: [[OFF_BEATS, 'chord']],
    left: TRIAD_LEFT,
  }),
  'straight-eight-boogie': rhythm({
    name: 'Straight eight boogie',
    section: 2,
    page: 15,
    meter: FOUR_FOUR,
    changes: 'bar',
    right: [[OFF_BEATS, 'chord']],
    left: BOOGIE_LEFT,
  }),
  'straight-eight-boogie-eighths': rhythm({
    name: 'Eight half beats',
    section: 2,
    page: 17,
    meter: FOUR_FOUR,
    changes: 'bar',
    right: [[EIGHT_HALF_BEATS, 'chord']],
    left: BOOGIE_LEFT,
  }),
  'extended-boogie': rhythm({
    name: 'Straight eight boogie, extended',
    section: 2,
    page: 24,
    meter: FOUR_FOUR,
    bars: 2,
    changes: 'bar',
    right: [[TWO_BARS_OFF_BEATS, 'chord']],
    left: EXTENDED_LEFT,
  }),
  'extended-boogie-eighths': rhythm({
    name: 'Eight half beats',
    section: 2,
    page: 25,
    meter: FOUR_FOUR,
    bars: 2,
    changes: 'bar',
    right: [[TWO_BARS_HALF_BEATS, 'chord']],
    left: EXTENDED_LEFT,
  }),
  'blueberry-hill': rhythm({
    name: 'Blueberry Hill',
    section: 2,
    page: 38,
    meter: TWELVE_EIGHT,
    changes: 'bar',
    right: [['1 2 3 4 5 6 7 8 9 10 11 12', 'chord']],
    left: [
      ['1', LOW_ROOT],
      ['6 10', [third()]],
      ['7 12', FIFTH],
    ],
  }),
  'boogie-shuffle': rhythm({
    name: '12/8 boogie shuffle',
    section: 2,
    page: 41,
    meter: TWELVE_EIGHT,
    changes: 'bar',
    right: [['1', 'chord']],
    left: [
      ['1 3 7 9', ROOT_WITH_FIFTH],
      ['4 6 10 12', ROOT_WITH_SIXTH],
    ],
  }),
  'blues-brothers': rhythm({
    name: 'Blues Brothers',
    section: 2,
    page: 51,
    meter: FOUR_FOUR,
    bars: 2,
    changes: 'bar',
    right: [
      ['1 2', [root(1), third(1), fifth(1)], { asWritten: true }],
      ['3 4 2:3 2:4', [root(1), fourth(1), sixth(1)], { asWritten: true }],
      ['2:1 2:2', [root(1), fifth(1), flatSeventh(1)], { asWritten: true }],
    ],
    left: [
      ['2& 2:2&', LOW_ROOT],
      ['4& 2:4&', LOW_ROOT, { leadsIn: true }],
    ],
  }),
} as const satisfies Record<string, Rhythm>

export type RhythmId = keyof typeof RHYTHMS

export function getRhythm(id: RhythmId): Rhythm {
  return RHYTHMS[id]
}

// Without it the pattern is the left hand's alone, under a tune.
export const hasRightHand = ({ notes }: Rhythm): boolean =>
  notes.some(({ hand }) => hand === 'rh')

// Whether it plays chords in any inversion, and not only single notes.
export const playsChords = ({ notes }: Rhythm): boolean =>
  notes.some(({ play }) => typeof play === 'string')
