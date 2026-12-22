// The daily goal's steps: minute by minute up to 5, then in fives.

import { MAX_GOAL_MINUTES } from '../shared/appState'

export function goalUp(minutes: number): number {
  return Math.min(
    MAX_GOAL_MINUTES,
    minutes < 5 ? minutes + 1 : Math.floor(minutes / 5) * 5 + 5,
  )
}

export function goalDown(minutes: number): number {
  return Math.max(
    1,
    minutes <= 5 ? minutes - 1 : Math.ceil(minutes / 5) * 5 - 5,
  )
}
