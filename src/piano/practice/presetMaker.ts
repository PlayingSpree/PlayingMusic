import { spellRoot, type WrittenChord } from '../theory'
import { readProgression, type TextProblem } from './ownProgressions'
import type { Pool } from './pool'
import { isScalePreset, type PoolChord, type Preset } from './presets'
import {
  poolChordKey,
  remapProgress,
  type PresetProgressRecord,
} from './progress'
import { songChordLabel } from './song'

// Making a preset of the player's own (PIANO.md §7.7): its chords as one line of
// text, typed or played in, and what becomes of its progress.

// More than every chord the app knows on every root.
const MAX_WORDS = 300

export interface ListedChord {
  text: string // as written
  chord: PoolChord | null // null: not one the app can read
}

export interface ChordList {
  // Each chord once, in the order written, which is the order they open in.
  items: readonly ListedChord[]
  chords: readonly PoolChord[]
  problems: readonly TextProblem[]
  // A bass note was written, which a preset leaves to its voicings.
  slash: boolean
}

export function readChordList(text: string): ChordList {
  const read = readProgression(text, MAX_WORDS)
  const seen = new Set<string>()
  const items: ListedChord[] = []
  let slash = false
  for (const { text: word, chord: written } of read.bars.flat()) {
    slash ||= written?.bass !== undefined
    const chord = written && poolChordOf(written)
    const key = chord === null ? word : poolChordKey(chord)
    if (seen.has(key)) continue
    seen.add(key)
    items.push({ text: word, chord })
  }
  return {
    items,
    chords: items.flatMap(({ chord }) => (chord === null ? [] : [chord])),
    problems: read.problems,
    slash,
  }
}

function poolChordOf({ root, typeId }: WrittenChord): PoolChord {
  return { root: root.pc, typeId }
}

export function chordListText(chords: readonly PoolChord[]): string {
  return chords
    .map(({ root, typeId }) => songChordLabel(spellRoot(root), typeId))
    .join(' ')
}

const textOf = (items: readonly ListedChord[]) =>
  items.map((item) => item.text).join(' ')

export function removeListed(list: ChordList, index: number): string {
  return textOf(list.items.filter((_, i) => i !== index))
}

// The chord one place earlier (-1) or later (1), with its neighbour in its place.
export function moveListed(list: ChordList, index: number, by: -1 | 1): string {
  const items = [...list.items]
  const [moved] = items.splice(index, 1)
  if (moved !== undefined) items.splice(index + by, 0, moved)
  return textOf(items)
}

const waysToPlay = (preset: Preset): readonly string[] =>
  isScalePreset(preset) ? preset.shapeIds : preset.voicingIds

// The progress a copy starts with (§5.1): what the first one has passed and
// opened, by chord. Null for a fresh start: nothing is passed yet, or the copy
// asks for a voicing the first never did.
export function progressForCopy(
  source: Pool,
  copy: Pool,
): PresetProgressRecord | null {
  if (source.progress.passed === 0) return null
  const known = new Set(waysToPlay(source.preset))
  if (waysToPlay(copy.preset).some((id) => !known.has(id))) return null
  return remapProgress(
    source.chordOrder,
    copy.chordOrder,
    source.progressRecord,
    copy.learning,
  )
}

// The passed chords an edit takes out, which lose their pass with it.
export function passedTakenOut(
  before: Pool,
  after: readonly string[],
): string[] {
  const kept = new Set(after)
  return before
    .passList()
    .filter((entry) => entry.passed && !kept.has(entry.key))
    .map((entry) => entry.label)
}
