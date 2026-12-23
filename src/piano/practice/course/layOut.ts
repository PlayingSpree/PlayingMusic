import {
  spellChordTone,
  type ChordInterval,
  type NamedChord,
  type NoteSpelling,
} from '../../theory'
import {
  FIXED_TONES,
  type PatternNote,
  type PatternTone,
  type Rhythm,
} from './patterns'

// A rhythm laid over a progression: what each hand plays, when, and on which
// chord. This is where the rules between bars live: a new chord starts the
// pattern over, and one that comes inside a bar brings its root with it.

export interface LaidNote extends Omit<PatternNote, 'leadsIn'> {
  // `at` is counts from the progression's start; a pickup is below 0.
  chord: NamedChord
}

interface Span {
  chord: NamedChord
  start: number
  end: number
}

// The same chord in another shape is another one to play.
type Shaped = NamedChord & { shape?: string }

export function sameChord(a: Shaped, b: Shaped): boolean {
  return (
    a.chord.root === b.chord.root &&
    a.chord.type === b.chord.type &&
    a.bass.pc === b.bass.pc &&
    a.shape === b.shape
  )
}

// How long each chord lasts, a chord played again running on.
function spansOf(
  bars: readonly (readonly NamedChord[])[],
  counts: number,
): Span[] {
  const spans: Span[] = []
  bars.forEach((bar, b) =>
    bar.forEach((chord, i) => {
      const start = (b + i / bar.length) * counts
      const end = (b + (i + 1) / bar.length) * counts
      const last = spans.at(-1)
      if (last && sameChord(last.chord, chord)) last.end = end
      else spans.push({ chord, start, end })
    }),
  )
  return spans
}

const bassRoot = (at: number, chord: NamedChord): LaidNote => ({
  at,
  hand: 'lh',
  play: [{ tone: 'root', octave: 0 }],
  chord,
})

export function layOut(
  rhythm: Rhythm,
  bars: readonly (readonly NamedChord[])[],
): LaidNote[] {
  const { counts } = rhythm.meter
  const spans = spansOf(bars, counts)
  const spanAt = (at: number) => spans.find((s) => at >= s.start && at < s.end)
  const laid: LaidNote[] = []

  if (rhythm.once) {
    for (const { chord, start, end } of spans) {
      for (const note of rhythm.notes) {
        const at = start + note.at
        if (at < end) laid.push({ ...note, at, chord })
      }
    }
    return laid
  }

  // The bar before the first holds nothing but what leads into it.
  for (let bar = -1; bar < bars.length; bar++) {
    const barStart = bar * counts
    const span = spanAt(barStart)
    // The bar this chord's pattern started in.
    const from = span ? Math.ceil(span.start / counts) : 0
    const turn = bar < 0 ? rhythm.bars - 1 : (bar - from) % rhythm.bars
    for (const { leadsIn, ...note } of rhythm.notes) {
      if (Math.floor(note.at / counts) !== turn) continue
      if (bar < 0 && !leadsIn) continue
      const at = barStart + note.at - turn * counts
      // Nothing follows the last bar, so there it stays on its own chord.
      const chord = ((leadsIn && spanAt(barStart + counts)) ?? spanAt(at))
        ?.chord
      if (chord) laid.push({ ...note, at, chord })
    }
  }

  for (const { chord, start } of spans.slice(1)) {
    const { onChange } = rhythm
    const inBar = start % counts !== 0 && rhythm.changes === 'anywhere'
    const replaced = (note: LaidNote) =>
      note.at === start &&
      ((inBar && note.hand === 'lh') ||
        (onChange !== undefined && note.hand === 'rh'))
    laid.splice(0, laid.length, ...laid.filter((note) => !replaced(note)))
    if (inBar) laid.push(bassRoot(start, chord))
    if (onChange) laid.push({ at: start, hand: 'rh', ...onChange, chord })
  }
  return laid.sort((a, b) => a.at - b.at)
}

function intervalOf(
  tone: PatternTone['tone'],
  chord: NamedChord,
): ChordInterval {
  if (tone === 'root') return { semitones: 0, degree: 1 }
  if (tone === 'third' || tone === 'fifth') {
    // By place rather than number: a sus chord's second or fourth stands where
    // the third would.
    const own = chord.chord.type.intervals[tone === 'third' ? 1 : 2]
    if (!own) throw new Error(`${chord.chord.type.id} has no ${tone}`)
    return own
  }
  return FIXED_TONES[tone]
}

// The note a tone asks for. The left hand's root is the bass, so a slash chord
// puts the note after the slash there.
export function toneSpelling(
  { tone }: Pick<PatternTone, 'tone'>,
  chord: NamedChord,
  hand: PatternNote['hand'],
): NoteSpelling {
  if (tone === 'root' && hand === 'lh') return chord.bass
  return spellChordTone(chord.root, intervalOf(tone, chord))
}
