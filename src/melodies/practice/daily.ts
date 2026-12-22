// This side's daily records (MELODIES.md §5). The goal and streak arithmetic is
// the whole app's and lives in shared/days, re-exported here. Pure TS.

import type { PracticeDay } from '../../shared/days'
import type { DayTallies } from './history'

export {
  computeStreak,
  DATE_KEY_PATTERN,
  goalMinutesLeft,
  localDateKey,
  parseDateKey,
  previousDateKey,
} from '../../shared/days'

export interface DailyRecord extends PracticeDay {
  // Per preset and mode (§5). Absent on days saved before spec 0.20.0.
  tallies?: DayTallies
}

export type DailyRecords = Readonly<Record<string, DailyRecord>>

export function addActiveMinutes(
  records: DailyRecords,
  dateKey: string,
  minutes: number,
): DailyRecords {
  const activeMinutes = (records[dateKey]?.activeMinutes ?? 0) + minutes
  return {
    ...records,
    [dateKey]: { ...records[dateKey], date: dateKey, activeMinutes },
  }
}
