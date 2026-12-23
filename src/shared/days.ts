// Practice days, the daily goal and the streak (DESIGN.md §3): the arithmetic
// both sides and the app shell share. One entry per local day; streaks are
// always *derived* from the days against the current goal — nothing is stored,
// so a changed goal can never disagree with a cached counter. Pure TS.

// All a day needs to count towards the goal. Each side's own daily record
// holds more (prompt counts, tallies) and satisfies this structurally.
export interface PracticeDay {
  date: string // local 'YYYY-MM-DD', also the day's key
  activeMinutes: number
}

export type PracticeDays = Readonly<Record<string, PracticeDay>>

export const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

// Local-timezone day key — days follow the player's clock.
export function localDateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

// 'YYYY-MM-DD' → local Date at noon. Noon keeps day arithmetic safe on DST
// days (23/25-hour days shift midnight, never noon).
export function parseDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1, 12)
}

export function previousDateKey(key: string): string {
  const date = parseDateKey(key)
  date.setDate(date.getDate() - 1)
  return localDateKey(date)
}

export function addDays(key: string, days: number): string {
  const date = parseDateKey(key)
  date.setDate(date.getDate() + days)
  return localDateKey(date)
}

export function daysBetween(from: string, to: string): number {
  const ms = parseDateKey(to).getTime() - parseDateKey(from).getTime()
  return Math.round(ms / 86_400_000)
}

// The last `count` day keys ending at `todayKey`, oldest first.
export function lastDateKeys(todayKey: string, count: number): string[] {
  const keys: string[] = []
  const date = parseDateKey(todayKey)
  for (let i = 0; i < count; i++) {
    keys.unshift(localDateKey(date))
    date.setDate(date.getDate() - 1)
  }
  return keys
}

export function minutesOn(days: PracticeDays, key: string): number {
  return days[key]?.activeMinutes ?? 0
}

export function meetsGoal(
  day: PracticeDay | undefined,
  goalMinutes: number,
): boolean {
  return day !== undefined && day.activeMinutes >= goalMinutes
}

// What is left of today's goal, in minutes; zero once it's met.
export function goalMinutesLeft(
  days: PracticeDays,
  goalMinutes: number,
  todayKey: string,
): number {
  return Math.max(0, goalMinutes - minutesOn(days, todayKey))
}

// Consecutive local days meeting the goal, ending today. A today that hasn't
// met the goal *yet* doesn't break the chain — the streak counts from
// yesterday until the day is actually over.
export function computeStreak(
  days: PracticeDays,
  goalMinutes: number,
  todayKey: string,
): number {
  let day = meetsGoal(days[todayKey], goalMinutes)
    ? todayKey
    : previousDateKey(todayKey)
  let streak = 0
  while (meetsGoal(days[day], goalMinutes)) {
    streak += 1
    day = previousDateKey(day)
  }
  return streak
}

// Longest goal-met run anywhere in the days.
export function computeBestStreak(
  days: PracticeDays,
  goalMinutes: number,
): number {
  let best = 0
  let run = 0
  let previous: string | null = null
  const met = Object.values(days)
    .filter((day) => meetsGoal(day, goalMinutes))
    .map((day) => day.date)
    .sort()
  for (const date of met) {
    run = previous !== null && previousDateKey(date) === previous ? run + 1 : 1
    best = Math.max(best, run)
    previous = date
  }
  return best
}

// Several sides' days as one: a day's minutes add up (§3), so ten minutes
// split between piano and melodies meet a ten-minute goal.
export function combineDays(...sources: readonly PracticeDays[]): PracticeDays {
  const out: Record<string, PracticeDay> = {}
  for (const days of sources) {
    for (const [key, { activeMinutes }] of Object.entries(days)) {
      out[key] = {
        date: key,
        activeMinutes: minutesOn(out, key) + activeMinutes,
      }
    }
  }
  return out
}
