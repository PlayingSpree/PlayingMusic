import VexFlow, {
  Accidental,
  Barline,
  Beam,
  Dot,
  Formatter,
  Fraction,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  Voice,
} from 'vexflow/bravura'
import {
  barAccidentals,
  HANDS,
  staffStep,
  vexflowKeySpec,
  type Hand,
  type Score,
  type ScoreEvent,
  type SpelledNote,
} from '../theory'

// Draws a score on grand staves with VexFlow (PIANO.md §6.8) and reports where
// everything landed, so what is laid over the page — the band, the marks — needs
// no VexFlow of its own. Loaded lazily with the rest of the notation.

export const INK = '#1e293b' // slate-800
const LINE_GAP = 10 // between a staff's lines, as VexFlow draws them
const STEP = LINE_GAP / 2
const MARGIN = 30
const SIGNS_GAP = 12 // between a system's signs and its first note
const HEAD_HALF = 6 // from a note's left edge to its middle

// Middle C is step 28. The lines at the foot and the head of each staff.
const FOOT: Record<Hand, number> = { rh: 30, lh: 18 }
const HEAD: Record<Hand, number> = { rh: 38, lh: 26 }
const CLEF: Record<Hand, 'treble' | 'bass'> = { rh: 'treble', lh: 'bass' }

// Room around the staves: above and below each system for its marks, and
// between its two staves. Notes past the lines push it out further.
const EDGE = 58
const BETWEEN = 50

export interface DrawnSystem {
  firstBar: number
  bars: number
  top: number
  bottom: number
  // The y of each staff's lowest line.
  foot: Record<Hand, number>
}

export interface DrawnScore {
  width: number
  height: number
  systems: readonly DrawnSystem[]
  // The x of each event's note heads, by bar, hand and place in the bar.
  x: ReadonlyMap<string, number>
  // The parts to recolor once an event has been played.
  parts: ReadonlyMap<string, readonly SVGElement[]>
}

export const eventKey = (bar: number, hand: Hand, event: number): string =>
  `${bar}:${hand}:${event}`

// The y of a line or space on one hand's staff.
export function stepY(system: DrawnSystem, hand: Hand, step: number): number {
  return system.foot[hand] - (step - FOOT[hand]) * STEP
}

const DURATIONS: Record<number, string> = {
  3: '16',
  6: '8',
  9: '8d',
  12: 'q',
  18: 'qd',
  24: 'h',
  36: 'hd',
  48: 'w',
}

const fontsReady = () => VexFlow.loadFonts('Bravura', 'Academico')

function pitchKey(note: SpelledNote): string {
  const marks =
    note.accidental >= 0
      ? '#'.repeat(note.accidental)
      : 'b'.repeat(-note.accidental)
  return `${note.letter.toLowerCase()}${marks}/${note.octave}`
}

function drawnNotes(
  events: readonly ScoreEvent[],
  hand: Hand,
  score: Score,
): StaveNote[] {
  const clef = CLEF[hand]
  const glyphs = barAccidentals(events, score.signature)
  return events.map((event, i) => {
    if (event.notes.length === 0) {
      return new StaveNote({
        keys: [hand === 'rh' ? 'd/5' : 'f/3'],
        duration: 'wr',
        clef,
        alignCenter: true,
      })
    }
    const duration = DURATIONS[event.ticks]
    if (duration === undefined) throw new Error(`No note of ${event.ticks}`)
    const note = new StaveNote({
      keys: event.notes.map(pitchKey),
      duration,
      clef,
      autoStem: true,
    })
    glyphs[i]?.forEach((glyph, n) => {
      if (glyph !== null) note.addModifier(new Accidental(glyph), n)
    })
    if (duration.endsWith('d')) Dot.buildAndAttach([note], { all: true })
    return note
  })
}

// The least a unit of `barWeight` can be drawn in without notes touching.
const WEIGHT_WIDTH = 26

// How much width a bar asks for: its notes, and the accidentals before them.
function barWeight(score: Score, bar: number): number {
  const events = score.bars[bar]
  if (events === undefined) return 0
  const starts = new Set<number>()
  let glyphs = 0
  for (const hand of HANDS) {
    let at = 0
    for (const event of events[hand]) {
      if (event.notes.length > 0) starts.add(at)
      at += event.ticks
    }
    glyphs += barAccidentals(events[hand], score.signature)
      .flat()
      .filter((glyph) => glyph !== null).length
  }
  return 3 + starts.size + glyphs * 0.5
}

function extent(
  score: Score,
  bars: readonly number[],
  hand: Hand,
): { low: number; high: number } {
  const steps = bars.flatMap(
    (bar) =>
      score.bars[bar]?.[hand].flatMap((event) => event.notes.map(staffStep)) ??
      [],
  )
  return {
    low: Math.min(FOOT[hand], ...steps),
    high: Math.max(HEAD[hand], ...steps),
  }
}

export async function drawScore(
  host: HTMLElement,
  score: Score,
  { minWidth, barsPerSystem }: { minWidth: number; barsPerSystem: number },
): Promise<DrawnScore> {
  await fontsReady()
  host.replaceChildren()
  const renderer = new Renderer(host as HTMLDivElement, Renderer.Backends.SVG)
  const context = renderer.getContext()
  const x = new Map<string, number>()
  const parts = new Map<string, SVGElement[]>()
  const systems: DrawnSystem[] = []
  const key = vexflowKeySpec(score.signature)
  const { beats, beatValue } = score.time

  const rows: number[][] = []
  score.bars.forEach((_, bar) => {
    if (bar % barsPerSystem === 0) rows.push([])
    rows[rows.length - 1]?.push(bar)
  })

  // A page too dense for the width gets a wider sheet, and so smaller notes,
  // rather than more lines: it has to stay on one screen.
  const signs = 45 + SIGNS_GAP + signatureWidth(key)
  const width = Math.max(
    minWidth,
    ...rows.map((bars, row) => {
      const weight = bars.reduce((sum, bar) => sum + barWeight(score, bar), 0)
      return 2 * MARGIN + leadOf(signs, row) + weight * WEIGHT_WIDTH
    }),
  )

  let y = 0
  const placed = rows.map((bars) => {
    const right = extent(score, bars, 'rh')
    const left = extent(score, bars, 'lh')
    const top = y
    const rhHead = top + EDGE + (right.high - HEAD.rh) * STEP
    const rhFoot = rhHead + 4 * LINE_GAP
    const lhHead =
      rhFoot +
      BETWEEN +
      Math.max(0, FOOT.rh - right.low - 2) * STEP +
      Math.max(0, left.high - HEAD.lh - 2) * STEP
    const lhFoot = lhHead + 4 * LINE_GAP
    const bottom = lhFoot + EDGE + (FOOT.lh - left.low) * STEP
    y = bottom
    const system: DrawnSystem = {
      firstBar: bars[0] ?? 0,
      bars: bars.length,
      top,
      bottom,
      foot: { rh: rhFoot, lh: lhFoot },
    }
    systems.push(system)
    return { bars, rhHead, lhHead }
  })
  renderer.resize(width, y)

  placed.forEach(({ bars, rhHead, lhHead }, row) => {
    const lead = leadOf(signs, row)
    const weights = bars.map((bar) => barWeight(score, bar))
    const total = weights.reduce((sum, w) => sum + w, 0)
    const free = width - 2 * MARGIN - lead
    let left = MARGIN
    bars.forEach((bar, i) => {
      const events = score.bars[bar]
      if (events === undefined) return
      const barWidth = (free * (weights[i] ?? 0)) / total + (i === 0 ? lead : 0)
      const last = bar === score.bars.length - 1
      const staves = {
        rh: new Stave(left, rhHead - 4 * LINE_GAP, barWidth),
        lh: new Stave(left, lhHead - 4 * LINE_GAP, barWidth),
      }
      for (const hand of HANDS) {
        const stave = staves[hand]
        if (i === 0) {
          stave.addClef(CLEF[hand]).addKeySignature(key)
          if (row === 0) stave.addTimeSignature(`${beats}/${beatValue}`)
        }
        if (last) stave.setEndBarType(Barline.type.END)
      }
      const start =
        Math.max(staves.rh.getNoteStartX(), staves.lh.getNoteStartX()) +
        (i === 0 ? SIGNS_GAP : 0)
      for (const hand of HANDS) {
        staves[hand].setNoteStartX(start)
        staves[hand].setContext(context).draw()
      }
      const connect = (type: 'brace' | 'singleLeft' | 'singleRight') =>
        new StaveConnector(staves.rh, staves.lh)
          .setType(type)
          .setContext(context)
          .draw()
      if (i === 0) {
        connect('brace')
        connect('singleLeft')
      }
      if (last) {
        new StaveConnector(staves.rh, staves.lh)
          .setType('boldDoubleRight')
          .setContext(context)
          .draw()
      } else {
        connect('singleRight')
      }

      const notes = {
        rh: drawnNotes(events.rh, 'rh', score),
        lh: drawnNotes(events.lh, 'lh', score),
      }
      const voices = HANDS.map((hand) =>
        new Voice({ numBeats: beats, beatValue })
          .setMode(Voice.Mode.SOFT) // a whole rest fills a bar of any length
          .addTickables(notes[hand]),
      )
      const formatter = new Formatter()
      for (const voice of voices) formatter.joinVoices([voice])
      formatter.format(voices, left + barWidth - start - 18)

      HANDS.forEach((hand, h) => {
        const beams = Beam.generateBeams(
          notes[hand].filter(
            (_, n) => (events[hand][n]?.notes.length ?? 0) > 0,
          ),
          {
            groups: [beatValue === 8 ? new Fraction(3, 8) : new Fraction(1, 4)],
          },
        )
        voices[h]?.draw(context, staves[hand])
        for (const beam of beams) beam.setContext(context).draw()
        const byNote = new Map<unknown, SVGElement[]>()
        notes[hand].forEach((note, n) => {
          if ((events[hand][n]?.notes.length ?? 0) === 0) return
          const at = eventKey(bar, hand, n)
          x.set(at, note.getAbsoluteX() + HEAD_HALF)
          const own = drawnParts(host, note)
          byNote.set(note, own)
          parts.set(at, own)
        })
        // A beam turns with the last note under it.
        for (const beam of beams) {
          const under = beam.getNotes()
          const end = under[under.length - 1]
          byNote.get(end)?.push(...drawnParts(host, beam))
        }
      })
      left += barWidth
    })
  })

  const svg = host.querySelector('svg')
  if (svg !== null) {
    svg.setAttribute('viewBox', `0 0 ${width} ${y}`)
    svg.removeAttribute('width')
    svg.removeAttribute('height')
    svg.style.cssText = 'display:block;width:100%;height:auto'
  }
  return { width, height: y, systems, x, parts }
}

// What VexFlow drew for a note or a beam. Its own getSVGElement looks in the
// document, which a page being drawn isn't in yet.
function drawnParts(
  host: HTMLElement,
  drawn: { getAttribute(name: string): unknown },
): SVGElement[] {
  const id = CSS.escape(`vf-${String(drawn.getAttribute('id'))}`)
  return [...host.querySelectorAll<SVGElement>(`#${id}`)]
}

// The clef and the signature take their own width, and the first line's time.
const leadOf = (signs: number, row: number) => signs + (row === 0 ? 25 : 0)

const SIGN_WIDTH = 11
const SHARPS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']
const FLATS = ['C', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb']

function signatureWidth(key: string): number {
  return SIGN_WIDTH * Math.max(SHARPS.indexOf(key), FLATS.indexOf(key), 0)
}
