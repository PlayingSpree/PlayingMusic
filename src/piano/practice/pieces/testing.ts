// Test-only: a written note from what the test is about.

import type { WrittenNote } from './written'

export function written({
  at,
  midi,
  ...rest
}: Partial<WrittenNote> & Pick<WrittenNote, 'at' | 'midi'>): WrittenNote {
  return {
    bar: Math.floor(at),
    at,
    length: 0.25,
    midi,
    step: 0,
    part: 0,
    staff: 0,
    kind: 'note',
    ornament: null,
    rolled: false,
    ...rest,
  }
}
