// A piece with its repeats played out (PIANO.md §6.9): the bars in the order they
// come, each as often as it does. To whoever follows or times it that is a longer
// piece without any; only the page and the marks still go by the written bars.
// Pure.

import type { BarRange } from './choices'
import type { BarPass } from './marks'
import { barLength, upbeat } from './meter'
import { DEFAULT_TEMPO } from './sound'
import type { WrittenBar, WrittenNote, WrittenPiece } from './written'

// A file can ask for a bar a million times over. More bars than this many times
// the written ones isn't music.
const MOST_TIMES = 10
const SAME = 1e-6

export interface PlayedPiece {
  notes: readonly WrittenNote[]
  bars: readonly WrittenBar[]
  // The written bar each of `bars` is; null where they are the written ones.
  order: readonly number[] | null
}

export const pageBar = ({ order }: Pick<PlayedPiece, 'order'>, bar: number) =>
  order?.[bar] ?? bar

// The order of the bars, from every place the music goes through. Undefined where
// that is just the page's.
export function barOrder(
  places: Iterable<{ bar: number; at: number }>,
  bars: number,
): number[] | undefined {
  const visited: number[] = []
  let [lastBar, lastAt] = [-1, 0]
  for (const { bar, at } of places) {
    // A bar can be its own repeat.
    if (bar !== lastBar || at <= lastAt) visited.push(bar)
    if (visited.length > bars * MOST_TIMES) return undefined
    ;[lastBar, lastAt] = [bar, at]
  }
  // A bar without even a rest in it is no place, but it takes its time.
  const known = new Set(visited)
  const order = visited.flatMap((bar, i) => {
    let from = bar
    while (from > (visited[i - 1] ?? -1) + 1 && !known.has(from - 1)) from--
    return Array.from({ length: bar - from + 1 }, (_, k) => from + k)
  })
  return order.every((bar, i) => bar === i) ? undefined : order
}

export function playOut(
  { notes, bars }: Pick<WrittenPiece, 'notes' | 'bars'>,
  order: readonly number[],
): PlayedPiece {
  const tempos = pageTempos(bars)
  const inBar = new Map<number, WrittenNote[]>()
  for (const note of notes) {
    inBar.set(note.bar, [...(inBar.get(note.bar) ?? []), note])
  }
  const played: { notes: WrittenNote[]; bars: WrittenBar[] } = {
    notes: [],
    bars: [],
  }
  let at = 0
  let tempo = DEFAULT_TEMPO
  order.forEach((page, i) => {
    const bar = bars[page]
    if (bar === undefined) return
    const [before, after] = [order[i - 1] ?? -1, order[i + 1]]
    const back = page <= before
    // Back in a bar its tempo is what it was. Past an ending the music goes on as
    // it was, whatever the bars passed over did.
    const here = tempos[page]
    if (here && (back || here.marked || i === 0)) tempo = here.tempo
    const by = at - bar.at
    const length = barLength(bars, page)
    played.bars.push({
      ...bar,
      at,
      tempo,
      length,
      upbeat: upbeat(bars, page),
      ...(bar.tempos && {
        tempos: bar.tempos.map((change) => ({ ...change, at: change.at + by })),
      }),
      ...(bar.fermatas && {
        fermatas: bar.fermatas.map((each) => ({ ...each, at: each.at + by })),
      }),
    })
    tempo = bar.tempos?.at(-1)?.tempo ?? tempo
    for (const note of inBar.get(page) ?? []) {
      // A second ending's note tied from the bar before the first: what that
      // bar struck holds on through it.
      const start = note.at + by
      const held = note.tiedIn ? heldInto(played.notes, note, start) : -1
      const from = played.notes[held]
      if (from) {
        const length = start + note.length - from.at
        played.notes[held] = { ...from, length }
      }
      const again =
        back && note.kind === 'tied' && note.at < bar.at + SAME
          ? struckAgain(note, notes, bar.at)
          : from
            ? { ...note, kind: 'tied' as const }
            : note
      // Nothing rings on into a bar that doesn't come next.
      const ringsTo = after !== undefined && after <= page ? length : Infinity
      played.notes.push({
        ...again,
        bar: i,
        at: note.at + by,
        length: Math.min(again.length, bar.at + ringsTo - note.at),
        page: note,
      })
    }
    at += length
  })
  return { ...played, order }
}

// A note tied over the start of a repeat has nothing to be tied to the second
// time, so it is played, for as long as is left of it.
function struckAgain(
  tied: WrittenNote,
  notes: readonly WrittenNote[],
  start: number,
): WrittenNote {
  const from = notes.find(
    ({ kind, midi, part, staff, at, length }) =>
      kind === 'note' &&
      midi === tied.midi &&
      part === tied.part &&
      staff === tied.staff &&
      at < start - SAME &&
      at + length > start + SAME,
  )
  const length = from ? from.at + from.length - start : tied.length
  return { ...tied, kind: 'note', length }
}

// The note played so far that still sounds at `start` with this one's key, or -1.
function heldInto(
  played: readonly WrittenNote[],
  { midi, part, staff }: WrittenNote,
  start: number,
): number {
  return played.findLastIndex(
    (note) =>
      note.kind === 'note' &&
      note.midi === midi &&
      note.part === part &&
      note.staff === staff &&
      note.at < start - SAME &&
      note.at + note.length > start + SAME,
  )
}

// What each bar starts at, going down the page, and whether it says so itself. A
// mark may well repeat the tempo of the bar above it.
function pageTempos(
  bars: readonly WrittenBar[],
): { tempo: number; marked: boolean }[] {
  let tempo = DEFAULT_TEMPO
  return bars.map((bar) => {
    const starts = bar.tempo > 0 ? bar.tempo : tempo
    const marked = bar.marked ?? starts !== tempo
    tempo = bar.tempos?.at(-1)?.tempo ?? starts
    return { tempo: starts, marked }
  })
}

// Which of the bars played show on the page while the music is in `now`: going
// back starts the page afresh from there, so what lies ahead looks unplayed.
export function barsShown(
  { bars, order }: Pick<PlayedPiece, 'bars' | 'order'>,
  now: number,
): (bar: number) => boolean {
  if (order === null) return () => true
  const shown = new Set<number>()
  let first = Infinity
  for (let i = Math.min(now, bars.length - 1); i >= 0; i--) {
    const page = order[i] ?? 0
    if (page < first) shown.add(i)
    first = Math.min(first, page)
  }
  return (bar) => shown.has(bar)
}

// The bar to come that isn't the next one on the page, by the order of playing:
// where a repeat goes back to, or an ending on to; or the start of a loop, `wraps`,
// from its end. It is looked for past the end of this bar, and of those after it
// that have nothing to play. Null where the eye just goes on.
export function jumpAhead(
  { bars, order }: Pick<PlayedPiece, 'bars' | 'order'>,
  now: number,
  hasNotes: (bar: number) => boolean,
  wraps: BarRange | null = null,
): number | null {
  for (let bar = now; bar < bars.length; bar++) {
    if (bar > now && hasNotes(bar)) return null
    if (bar === wraps?.to) return wraps.from
    const next = order?.[bar + 1]
    if (next !== undefined && next !== (order?.[bar] ?? 0) + 1) return bar + 1
  }
  return null
}

// A pass as the written bars had it. A bar that came twice was still played in
// one pass, clean only if it was each time.
export function writtenPasses(
  passes: readonly BarPass[],
  piece: Pick<PlayedPiece, 'order'>,
): BarPass[] {
  const written = new Map<number, BarPass>()
  for (const { bar: played, slips, through } of passes) {
    const bar = pageBar(piece, played)
    const other = written.get(bar)
    written.set(bar, {
      bar,
      slips: slips + (other?.slips ?? 0),
      through: through || (other?.through ?? false),
    })
  }
  return [...written.values()]
}
