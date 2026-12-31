// A color for each hand, scale shape and voicing in the upcoming preview (PIANO.md
// §7.3), so that a change of hand or shape is seen before it is read. The word is
// always there as well. Green and red are left to right and wrong.
const TAG_COLORS: Readonly<Record<string, string>> = {
  rh: 'text-sky-300',
  lh: 'text-amber-300',

  'updown-1': 'text-teal-300',
  'up-2': 'text-orange-400',
  'updown-2': 'text-violet-400',
  'up-3': 'text-yellow-100',
  'updown-3': 'text-indigo-300',
  block: 'text-fuchsia-300',

  'root-position': 'text-teal-300',
  'first-inversion': 'text-violet-400',
  'second-inversion': 'text-orange-400',
  closed: 'text-indigo-300',
  open: 'text-yellow-100',
}
// A voicing the player built.
const OWN = 'text-fuchsia-300'

export const tagColor = (id: string): string => TAG_COLORS[id] ?? OWN
