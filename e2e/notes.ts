// MIDI numbers for what a screen asks, read off its name: "C♯ maj", "F major".

const PITCH_CLASS: Record<string, number> = {
  C: 0,
  'C♯': 1,
  'D♭': 1,
  D: 2,
  'D♯': 3,
  'E♭': 3,
  E: 4,
  F: 5,
  'F♯': 6,
  'G♭': 6,
  G: 7,
  'G♯': 8,
  'A♭': 8,
  A: 9,
  'A♯': 10,
  'B♭': 10,
  B: 11,
}

const MIDDLE_C = 60

// The root at or above middle C, from a name that starts with it.
export function rootOf(name: string): number {
  const letter = name.trim().split(' ')[0] ?? ''
  const pc = PITCH_CLASS[letter]
  if (pc === undefined) throw new Error(`no root in "${name}"`)
  return MIDDLE_C + pc
}

export function majorTriad(name: string): number[] {
  const root = rootOf(name)
  return [root, root + 4, root + 7]
}

export function majorScaleUp(name: string): number[] {
  const root = rootOf(name)
  return [0, 2, 4, 5, 7, 9, 11, 12].map((step) => root + step)
}
