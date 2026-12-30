import { SONG_STEPS } from '../practice'
import type { EasyStart, Reason, SessionSize, Thing } from '../practice/routine'
import { counted } from './sides'

// How the routine says things (PIANO.md §6.13), on Home and on its bar.

export const SIZE_NAMES: Record<SessionSize, string> = {
  short: 'Short',
  normal: 'Normal',
}

const EASY_NAMES: Record<EasyStart, string> = {
  chords: 'Known chords',
  reading: 'Reading',
  scales: 'Known scales',
  songsByEar: 'Songs by ear',
}

export function thingName(thing: Thing): string {
  switch (thing.kind) {
    case 'easy':
      return EASY_NAMES[thing.easy]
    case 'course':
      return 'The course'
    case 'piece':
      return thing.name
    case 'pick':
      return 'Your pick'
  }
}

const bars = (count: number) => `${count} bar${count === 1 ? '' : 's'}`

function reasonText(reason: Reason, thing: Thing): string {
  switch (reason.kind) {
    case 'passed': {
      const side = thing.kind === 'easy' && thing.easy === 'scales'
      return `You have passed ${counted(side ? 'scales' : 'chords', reason.count)}`
    }
    case 'level':
      return `New pages at level ${reason.level}`
    case 'songs':
      return `Songs with ${SONG_STEPS[reason.step]?.chords ?? 'four chords'}`
    case 'newLesson':
      return `New lesson: ${reason.name}`
    case 'due':
      return `No new lesson, ${reason.count} due for review`
    case 'nothingNew':
      return 'No new lesson, nothing due'
    case 'slipped':
      return `${bars(reason.bars)} slipped, the worst first`
    case 'unplayed':
      return `${bars(reason.bars)} not played yet`
    case 'allClean':
      return 'Every bar is clean, so the whole piece'
  }
}

// Why it was picked. Your pick is the player's own.
export const whyText = (thing: Thing): string | null =>
  thing.kind === 'pick' ? null : reasonText(thing.reason, thing)

// "Then 2 more: Waltz, Your pick"
export function thenText([, ...rest]: readonly Thing[]): string | null {
  if (rest.length === 0) return null
  return `Then ${rest.length} more: ${rest.map(thingName).join(', ')}`
}

export const minutesOf = (ms: number): number => Math.floor(ms / 60_000)

export const totalText = (playedMs: readonly number[]): string =>
  `Session done, ${minutesOf(playedMs.reduce((sum, ms) => sum + ms, 0))} min`
