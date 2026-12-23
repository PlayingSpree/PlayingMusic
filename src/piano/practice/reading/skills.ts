// What makes a note hard to read (PIANO.md §6.8): each spot asks for some of
// these, and a mistake there counts against the ones it was about. The Report
// names the worst, and the next pages lean on them.

import {
  barAccidentals,
  HANDS,
  keySignatureAlterations,
  spotsOf,
  staffStep,
  type Hand,
  type Score,
  type ScoreEvent,
  type SpelledNote,
  type Spot,
} from '../../theory'

export type SkillId =
  | 'skips'
  | 'leaps'
  | 'signature'
  | 'accidentals'
  | 'ledger'
  | 'chords'
  | 'together'
  | 'treble'
  | 'bass'
  | 'eighths'
  | 'dotted'
  | 'sixteenths'

export const SKILL_LABELS: Readonly<Record<SkillId, string>> = {
  skips: 'Skips',
  leaps: 'Leaps',
  signature: '♯ and ♭ of the key',
  accidentals: 'Accidentals',
  ledger: 'Ledger lines',
  chords: 'Chords',
  together: 'Hands together',
  treble: 'Treble staff',
  bass: 'Bass staff',
  eighths: 'Eighth notes',
  dotted: 'Dotted notes',
  sixteenths: 'Sixteenth notes',
}

export const SKILL_IDS = Object.keys(SKILL_LABELS) as readonly SkillId[]

export interface SkillCount {
  tries: number
  right: number
}

export type SkillCounts = Readonly<Partial<Record<SkillId, SkillCount>>>

export function addSkills(a: SkillCounts, b: SkillCounts): SkillCounts {
  const sum: Partial<Record<SkillId, SkillCount>> = { ...a }
  for (const id of SKILL_IDS) {
    const more = b[id]
    if (more === undefined) continue
    const had = sum[id] ?? { tries: 0, right: 0 }
    sum[id] = { tries: had.tries + more.tries, right: had.right + more.right }
  }
  return sum
}

// The lines and spaces of each staff, foot to head (middle C is 28).
const STAFF: Record<Hand, readonly [number, number]> = {
  rh: [30, 38],
  lh: [18, 26],
}
const LEAP = 3

// The melody's outer edge: what the eye follows from one note to the next.
export function lineStep(event: ScoreEvent, hand: Hand): number | null {
  const note = hand === 'rh' ? event.notes.at(-1) : event.notes[0]
  return note === undefined ? null : staffStep(note)
}

// The space just past a staff's edge needs no line of its own.
export function onLedgerLine(note: SpelledNote, hand: Hand): boolean {
  const [foot, head] = STAFF[hand]
  const step = staffStep(note)
  return step < foot - 1 || step > head + 1
}

// What each spot asks a reader to see, and which hands' notes ask it.
export type SpotSkills = ReadonlyMap<SkillId, ReadonlySet<Hand>>

export function spotSkills(score: Score, spots: readonly Spot[]): SpotSkills[] {
  const own = keySignatureAlterations(score.signature)
  const byEvent = new Map<string, SkillId[]>()
  for (const hand of HANDS) {
    let from: number | null = null
    score.bars.forEach((bar, barIndex) => {
      const glyphs = barAccidentals(bar[hand], score.signature)
      bar[hand].forEach((event, i) => {
        const at = lineStep(event, hand)
        if (at === null) {
          from = null
          return
        }
        const skills: SkillId[] = [hand === 'rh' ? 'treble' : 'bass']
        const move = from === null ? 0 : Math.abs(at - from)
        if (move >= LEAP) skills.push('leaps')
        else if (move === 2) skills.push('skips')
        from = at
        const drawn = glyphs[i]?.some((glyph) => glyph !== null) ?? false
        if (drawn) skills.push('accidentals')
        const keyed = event.notes.some(
          (note, n) =>
            note.accidental !== 0 &&
            glyphs[i]?.[n] === null &&
            own.get(note.letter) === note.accidental,
        )
        if (keyed) skills.push('signature')
        if (event.notes.some((note) => onLedgerLine(note, hand))) {
          skills.push('ledger')
        }
        if (event.notes.length > 1) skills.push('chords')
        byEvent.set(`${barIndex}:${hand}:${i}`, skills)
      })
    })
  }
  return spots.map((spot) => {
    const skills = new Map<SkillId, Set<Hand>>()
    for (const { hand, event } of spot.notes) {
      for (const id of byEvent.get(`${spot.bar}:${hand}:${event}`) ?? []) {
        skills.set(id, (skills.get(id) ?? new Set()).add(hand))
      }
    }
    if (new Set(spot.notes.map(({ hand }) => hand)).size > 1) {
      skills.set('together', new Set(HANDS))
    }
    return skills
  })
}

// The skill of holding a note this long, for the lengths that have one.
export function lengthSkill(ticks: number): SkillId | null {
  if (ticks === 6) return 'eighths'
  if (ticks === 3) return 'sixteenths'
  return ticks === 18 || ticks === 9 ? 'dotted' : null
}

// How much of a page asks for one skill, 0 to 1.
export function skillShare(score: Score, id: SkillId): number {
  const spots = spotsOf(score)
  if (spots.length === 0) return 0
  const asked = spotSkills(score, spots).filter((skills, i) => {
    const next = spots[i + 1]
    const length = next === undefined ? 0 : next.at - (spots[i]?.at ?? 0)
    return skills.has(id) || lengthSkill(length) === id
  })
  return asked.length / spots.length
}

export interface HardSkill extends SkillCount {
  id: SkillId
  label: string
}

// Below this many tries a skill has shown nothing yet, and one slip is luck.
const MIN_TRIES = 4
const MIN_MISSES = 2
const FINE_FROM = 0.95
// Every note is on one staff or the other, so whatever goes wrong goes wrong on
// a staff too. One is hard by itself only when it is misread this many times as
// often as the other.
const STANDS_OUT = 2

const missed = ({ tries, right }: SkillCount) => (tries - right) / tries

function staffStandsOut(id: SkillId, counts: SkillCounts): boolean {
  if (id !== 'treble' && id !== 'bass') return true
  const own = counts[id]
  const other = counts[id === 'treble' ? 'bass' : 'treble']
  if (own === undefined || other === undefined) return false
  if (other.tries < MIN_TRIES) return false
  return missed(own) >= STANDS_OUT * missed(other)
}

// Worst first. A share from few tries is pulled up a little, so 2 of 4 doesn't
// outrank 20 of 45.
export function hardSkills(counts: SkillCounts): HardSkill[] {
  const share = ({ tries, right }: SkillCount) => (right + 2) / (tries + 2)
  return SKILL_IDS.flatMap((id): HardSkill[] => {
    const count = counts[id]
    if (count === undefined || count.tries < MIN_TRIES) return []
    if (count.tries - count.right < MIN_MISSES) return []
    if (count.right / count.tries >= FINE_FROM) return []
    if (!staffStandsOut(id, counts)) return []
    return [{ id, label: SKILL_LABELS[id], ...count }]
  }).sort((a, b) => share(a) - share(b))
}
