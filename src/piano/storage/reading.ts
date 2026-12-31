// Reading's saved record (PIANO.md §6.8, §8): what was last picked on Home, the
// grades of the last pages at this level, and each day's tallies per level. A
// field of the piano side's state added within v2, so a save or backup without
// one reads as never read a page.

import {
  addTallies,
  EMPTY_TALLY,
  hardSkills,
  isReadingLevel,
  RECENT_PAGES,
  SKILL_IDS,
  type HardSkill,
  type ReadingTally,
  type SkillCount,
  type SkillCounts,
  type SkillId,
} from '../practice/reading'
import { COMBO_GRADE_ORDER, type ComboGrade } from '../practice/stats'
import { DATE_KEY_PATTERN, localDateKey } from '../../shared/days'
import type { AppStorage } from './appStorage'

// How many pages a session can run for; null is until End.
export const READING_LENGTHS: readonly (number | null)[] = [3, 5, 10, null]
export const DEFAULT_READING_LENGTH = 5

export const MIN_READING_TEMPO = 40
export const MAX_READING_TEMPO = 100
export const DEFAULT_READING_TEMPO = 60
export const READING_TEMPO_STEP = 5

// One day's tallies, by level: a day can span two, and they are never compared.
export type ReadingDay = Readonly<Record<string, ReadingTally>>

export interface ReadingChoices {
  level: number | null // null until the player has one
  length: number | null
  vanish: boolean // each bar goes as it is entered
  again: boolean // one more go at each page
  beat: boolean // a metronome that doesn't wait
  unmarked: boolean // nothing on the page until the grade
  tempo: number // beats a minute
}

export interface ReadingRecord extends ReadingChoices {
  // The last pages' grades at this level, oldest first.
  recent: readonly ComboGrade[]
  days: Readonly<Record<string, ReadingDay>>
}

export function emptyReading(): ReadingRecord {
  return {
    level: null,
    length: DEFAULT_READING_LENGTH,
    vanish: false,
    again: false,
    beat: false,
    unmarked: false,
    tempo: DEFAULT_READING_TEMPO,
    recent: [],
    days: {},
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

const isFigure = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value !== Infinity

const FIGURES = [
  'pages',
  'spots',
  'right',
  'timed',
  'inRhythm',
  'beats',
  'ms',
] as const

// Dropped whole when any figure in it can't be right, as stat records are.
function sanitizeTally(value: unknown): ReadingTally | null {
  const raw = asRecord(value)
  const tally = { ...EMPTY_TALLY, skills: sanitizeSkills(raw.skills) }
  for (const field of FIGURES) {
    const figure = raw[field]
    if (!isFigure(figure)) return null
    tally[field] = figure
  }
  const sound =
    tally.pages > 0 &&
    tally.right <= tally.spots &&
    tally.inRhythm <= tally.timed
  return sound ? tally : null
}

function sanitizeSkills(value: unknown): SkillCounts {
  const raw = asRecord(value)
  const skills: Partial<Record<SkillId, SkillCount>> = {}
  for (const id of SKILL_IDS) {
    const { tries, right } = asRecord(raw[id])
    if (isFigure(tries) && isFigure(right) && right <= tries) {
      skills[id] = { tries, right }
    }
  }
  return skills
}

export function sanitizeReading(value: unknown): ReadingRecord {
  const raw = asRecord(value)
  const days: Record<string, ReadingDay> = {}
  for (const [date, day] of Object.entries(asRecord(raw.days))) {
    if (!DATE_KEY_PATTERN.test(date)) continue
    const levels: Record<string, ReadingTally> = {}
    for (const [level, entry] of Object.entries(asRecord(day))) {
      const tally = sanitizeTally(entry)
      if (tally !== null && isReadingLevel(Number(level))) levels[level] = tally
    }
    if (Object.keys(levels).length > 0) days[date] = levels
  }
  const { tempo } = raw
  return {
    level: isReadingLevel(raw.level) ? raw.level : null,
    length: READING_LENGTHS.includes(raw.length as number | null)
      ? (raw.length as number | null)
      : DEFAULT_READING_LENGTH,
    vanish: raw.vanish === true,
    again: raw.again === true,
    beat: raw.beat === true,
    unmarked: raw.unmarked === true,
    tempo:
      typeof tempo === 'number' &&
      tempo >= MIN_READING_TEMPO &&
      tempo <= MAX_READING_TEMPO
        ? tempo
        : DEFAULT_READING_TEMPO,
    recent: Array.isArray(raw.recent)
      ? raw.recent
          .filter((grade): grade is ComboGrade =>
            COMBO_GRADE_ORDER.includes(grade as ComboGrade),
          )
          .slice(-RECENT_PAGES)
      : [],
    days,
  }
}

// The days a level was read on, oldest first.
export function levelDays(
  { days }: ReadingRecord,
  level: number,
): { date: string; tally: ReadingTally }[] {
  return Object.entries(days)
    .flatMap(([date, day]) => {
      const tally = day[level]
      return tally === undefined ? [] : [{ date, tally }]
    })
    .sort((a, b) => a.date.localeCompare(b.date))
}

const sumOf = (days: readonly { tally: ReadingTally }[]) =>
  days.reduce((sum, { tally }) => addTallies(sum, tally), EMPTY_TALLY)

// What a day is compared with (§7.4): the 30 days before it that the same level
// was read on. Null with none.
const BASELINE_DAYS = 30

export function readingBaseline(
  record: ReadingRecord,
  level: number,
  today: string,
): ReadingTally | null {
  const before = levelDays(record, level).filter(({ date }) => date < today)
  return before.length === 0 ? null : sumOf(before.slice(-BASELINE_DAYS))
}

// What is hard to read lately: the level's last few days, so that a thing which
// has been learned drops out.
const LATELY_DAYS = 5

export function hardLately(record: ReadingRecord, level: number): HardSkill[] {
  const days = levelDays(record, level).slice(-LATELY_DAYS)
  return hardSkills(sumOf(days).skills)
}

export function pagesRead(record: ReadingRecord): number {
  return Object.values(record.days)
    .flatMap((day) => Object.values(day))
    .reduce((sum, tally) => sum + tally.pages, 0)
}

// Where the reading store keeps its record.
export class PersistedReading {
  private readonly storage: AppStorage
  private readonly today: () => string

  constructor(
    storage: AppStorage,
    today: () => string = () => localDateKey(new Date()),
  ) {
    this.storage = storage
    this.today = today
  }

  get record(): ReadingRecord {
    return this.storage.state.reading
  }

  // Another level starts its count of last pages over.
  choose(patch: Partial<ReadingChoices>): void {
    this.storage.update((state) => {
      const { reading } = state
      const moved = patch.level !== undefined && patch.level !== reading.level
      const recent = moved ? [] : reading.recent
      return { ...state, reading: { ...reading, ...patch, recent } }
    })
  }

  addPage(level: number, tally: ReadingTally, grade: ComboGrade): void {
    const date = this.today()
    this.storage.update((state) => {
      const { days, recent } = state.reading
      const day = days[date] ?? {}
      const sum = addTallies(day[level] ?? EMPTY_TALLY, tally)
      return {
        ...state,
        reading: {
          ...state.reading,
          recent: [...recent, grade].slice(-RECENT_PAGES),
          days: { ...days, [date]: { ...day, [level]: sum } },
        },
      }
    })
  }
}
