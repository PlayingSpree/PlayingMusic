import { parseDateKey } from '../storage'

// A day as the Progress pages write it: "Dec 23".
export function shortDate(key: string): string {
  return parseDateKey(key).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}
