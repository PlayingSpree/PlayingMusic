// First-try accuracy over the daily records (PIANO.md §7.1). The goal and
// streak arithmetic is the whole app's and lives in shared/days, re-exported
// here so this side's screens find it with the records it reads.

import { lastDateKeys } from '../../shared/days'
import type { DailyRecord } from './schema'

export {
  computeBestStreak,
  computeStreak,
  lastDateKeys,
  localDateKey,
  meetsGoal,
  parseDateKey,
  previousDateKey,
} from '../../shared/days'

// Pooled first-try accuracy over the given day keys (total first-try ÷ total
// prompts). Null when no prompt was recorded across them.
function pooledFirstTry(
  records: Readonly<Record<string, DailyRecord>>,
  keys: readonly string[],
): number | null {
  let firstTry = 0
  let prompts = 0
  for (const key of keys) {
    const record = records[key]
    if (record !== undefined && record.prompts > 0) {
      firstTry += record.firstTrySuccesses
      prompts += record.prompts
    }
  }
  return prompts > 0 ? firstTry / prompts : null
}

// Home's Progress button (§7.1): this week's first-try accuracy and how it
// moved vs the prior week. "Week" is a rolling 7 days (today back 7) against
// the 7 before it — simpler than calendar weeks and fine for a trend arrow.
// The delta is null when either window has no prompts (nothing to compare).
export function weekFirstTryDelta(
  records: Readonly<Record<string, DailyRecord>>,
  todayKey: string,
): { accuracy: number | null; delta: number | null } {
  const keys = lastDateKeys(todayKey, 14)
  const prior = keys.slice(0, 7)
  const current = keys.slice(7)
  const accuracy = pooledFirstTry(records, current)
  const previous = pooledFirstTry(records, prior)
  const delta =
    accuracy !== null && previous !== null ? accuracy - previous : null
  return { accuracy, delta }
}
