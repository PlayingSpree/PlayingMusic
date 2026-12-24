// A piece's score, drawn by OpenSheetMusicDisplay and read back out of it (PIANO.md
// §6.9). The only file that knows the library: everyone else gets a WrittenPiece,
// and places on the page in pixels.

import {
  InstantaneousTempoExpression,
  MusicPartManagerIterator,
  OpenSheetMusicDisplay,
  RhythmInstruction,
  TempoType,
  type Note,
  type SourceMeasure,
  type VexFlowGraphicalNote,
} from 'opensheetmusicdisplay'
import {
  barOrder,
  likelyPiano,
  printedNumbers,
  scoreText,
  tempoChanges,
  type ScoreContent,
  type WrittenBar,
  type WrittenNote,
  type WrittenPiece,
} from '../practice/pieces'

// Pixels to one of the library's units, which is the space between two lines,
// at full size.
const UNIT = 10
const MIDI_OFFSET = 12
const LETTERS = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6] // by half tones above C

export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

// A bar across all its staves. `clear` is the lowest line above it that nothing
// is drawn over.
export interface BarBox extends Box {
  clear: number
}

export class Engraving {
  readonly written: WrittenPiece
  private readonly display: OpenSheetMusicDisplay
  private readonly host: HTMLElement
  private readonly sources: ReadonlyMap<WrittenNote, Note>
  private zoom = 1

  private constructor(host: HTMLElement, display: OpenSheetMusicDisplay) {
    this.host = host
    this.display = display
    const { written, sources } = read(display)
    this.written = written
    this.sources = sources
  }

  // Rejects what isn't MusicXML. Nothing in a file may make the browser fetch
  // anything, nor unpack without end: the library takes text that is no XML for an
  // address, so it only ever gets what scoreText lets through, and withoutColors
  // sees to the rest.
  static async load(
    host: HTMLElement,
    content: ScoreContent,
  ): Promise<Engraving> {
    const display = new OpenSheetMusicDisplay(host, {
      autoResize: false,
      disableCursor: true,
      keepWarm: false,
      // They take a lot of height, and most say "Untitled score".
      drawTitle: false,
      drawSubtitle: false,
      drawComposer: false,
      drawLyricist: false,
      drawCredits: false,
      drawPartNames: false,
      drawPartAbbreviations: false,
    })
    // A repeated bar as its notes, which are what is played, rather than as a %.
    display.EngravingRules.RenderMeasureRepeats = false
    await display.load(withoutColors(await scoreText(content)))
    return new Engraving(host, display)
  }

  // Draws to the host's width, or again after it changed.
  draw(part: number | null, zoom: number): void {
    this.display.Sheet.Instruments.forEach((instrument, i) => {
      instrument.Visible = part === null || i === part
    })
    this.zoom = zoom
    this.display.zoom = zoom
    this.display.updateGraphic()
    this.display.render()
  }

  destroy(): void {
    this.display.destroy()
  }

  private drawn(note: WrittenNote): VexFlowGraphicalNote | undefined {
    const source = this.sources.get(note.page ?? note)
    return (
      source &&
      (this.display.EngravingRules.GNote(source) as
        VexFlowGraphicalNote | undefined)
    )
  }

  // The drawing of the chord a note is in.
  element(note: WrittenNote): SVGGElement | undefined {
    return this.drawn(note)?.getSVGGElement() ?? undefined
  }

  // A note's head, in pixels from the host's corner.
  head(note: WrittenNote): Box | null {
    const drawn = this.drawn(note)
    const heads = drawn?.getNoteheadSVGs() ?? []
    const head = heads[drawn?.vfnoteIndex ?? 0] ?? heads[0]
    if (head === undefined) return null
    const corner = this.host.getBoundingClientRect()
    const { left, right, top, bottom } = head.getBoundingClientRect()
    return {
      left: left - corner.left,
      right: right - corner.left,
      top: top - corner.top,
      bottom: bottom - corner.top,
    }
  }

  // The staves the note is on, from the top line of the first to the bottom line
  // of the last; or only its own.
  staves(
    note: WrittenNote,
    own = false,
  ): { top: number; bottom: number } | null {
    const measure =
      this.drawn(note)?.parentVoiceEntry.parentStaffEntry.parentMeasure
    const lines = own
      ? measure && [measure.ParentStaffLine]
      : measure?.ParentMusicSystem.StaffLines
    const first = lines?.[0]
    const last = lines?.at(-1)
    if (first === undefined || last === undefined) return null
    const scale = UNIT * this.zoom
    return {
      top: first.PositionAndShape.AbsolutePosition.y * scale,
      bottom:
        (last.PositionAndShape.AbsolutePosition.y + last.StaffHeight) * scale,
    }
  }

  // The whole drawing, to show a part of it elsewhere as well.
  get picture(): SVGSVGElement | null {
    return this.host.querySelector('svg')
  }

  // Null for one that isn't drawn, as inside a rest of many bars.
  bar(index: number): BarBox | null {
    const measures = (
      this.display.GraphicSheet.MeasureList[index] ?? []
    ).filter((measure) => measure?.ParentStaffLine)
    const first = measures[0]
    const last = measures.at(-1)
    if (first === undefined || last === undefined) return null
    const scale = UNIT * this.zoom
    const { x } = first.PositionAndShape.AbsolutePosition
    const { width } = first.PositionAndShape.Size
    const line = first.ParentStaffLine
    const { x: lineX, y: top } = line.PositionAndShape.AbsolutePosition
    const middle = x - lineX + width / 2
    const highest = line.SkyBottomLineCalculator.getSkyLineMinInRange(
      middle - 1,
      middle + 1,
    )
    const under = last.ParentStaffLine
    return {
      left: x * scale,
      right: (x + width) * scale,
      top: top * scale,
      bottom:
        (under.PositionAndShape.AbsolutePosition.y + under.StaffHeight) * scale,
      clear: (top + Math.min(0, highest)) * scale,
    }
  }

  // How far apart two neighbouring lines and spaces are, in pixels.
  get step(): number {
    return (UNIT * this.zoom) / 2
  }
}

// The library draws a note in whatever color the file gives it, unchecked, and
// `url(http://…)` is one the browser goes and fetches. The page's colors are the
// app's to give anyway. The doctype goes too: it can give elements a color of
// their own the next time the text is read.
function withoutColors(xml: string): string {
  const score = new DOMParser().parseFromString(xml, 'application/xml')
  if (score.querySelector('parsererror') !== null) {
    throw new Error('Broken XML')
  }
  for (const element of score.querySelectorAll('*')) {
    for (const { name, localName } of [...element.attributes]) {
      if (localName.toLowerCase() === 'color') element.removeAttribute(name)
    }
  }
  return new XMLSerializer().serializeToString(score.documentElement)
}

// What a file holds, without drawing it.
export async function inspectScore(
  content: ScoreContent,
): Promise<WrittenPiece> {
  const engraving = await Engraving.load(document.createElement('div'), content)
  const { written } = engraving
  engraving.destroy()
  return written
}

function read(display: OpenSheetMusicDisplay): {
  written: WrittenPiece
  sources: Map<WrittenNote, Note>
} {
  const sources = new Map<WrittenNote, Note>()
  const { SourceMeasures, Instruments } = display.Sheet
  const parts = Instruments.map(({ Name, Staves }) => ({
    name: Name,
    staves: Staves.length,
  }))
  // A key is only told where it changes, and other instruments may be written in
  // one of their own.
  const keyStaff = Instruments[likelyPiano(parts)]?.Staves[0]?.idInMusicSheet
  let fifths = 0
  let tempo = 0
  let meter: WrittenBar['meter']
  // The file's own: for a bar without one the library counts for itself.
  const numbers = printedNumbers(
    SourceMeasures.map((m): number | undefined => m.MeasureNumberXML),
  )
  const bars = SourceMeasures.map((measure, i): WrittenBar => {
    fifths = measure.getKeyInstruction(keyStaff ?? 0)?.Key ?? fifths
    meter = meterOf(measure, keyStaff ?? 0) ?? meter
    const at = measure.AbsoluteTimestamp.RealValue
    // The library makes one up for a file without any.
    const changes = display.Sheet.HasBPMInfo ? temposOf(measure) : []
    const [first] = changes
    const own = first && first.at - at < 1e-6 ? changes.shift() : undefined
    const starts = own?.tempo ?? tempo
    tempo = changes.at(-1)?.tempo ?? starts
    return {
      at,
      tempo: starts,
      ...(own?.marked && { marked: true }),
      ...(changes.length > 0 && {
        tempos: changes.map((change) => ({
          at: change.at,
          tempo: change.tempo,
        })),
      }),
      length: measure.Duration.RealValue,
      ...(meter && { meter }),
      fifths,
      ...(numbers && { number: numbers[i] }),
    }
  })
  SourceMeasures.forEach((measure, bar) => {
    for (const container of measure.VerticalSourceStaffEntryContainers) {
      const at = container.getAbsoluteTimestamp().RealValue
      for (const entry of container.StaffEntries) {
        for (const voice of entry?.VoiceEntries ?? []) {
          for (const note of voice.Notes) {
            // One that isn't printed is only there for the program's playback.
            if (note.isRest() || !note.Pitch || !note.PrintObject) continue
            if (note.IsCueNote) continue
            const staff = note.ParentStaff
            const instrument = staff.ParentInstrument
            const tie = note.NoteTie
            const length = tie
              ? tie.Notes.reduce((sum, n) => sum + n.Length.RealValue, 0)
              : note.Length.RealValue
            sources.set(
              {
                bar,
                at,
                length,
                // A quarter tone has no key: the nearest one, or the band would
                // wait for it forever.
                midi: Math.round(note.halfTone) + MIDI_OFFSET,
                step: stepOf(note),
                part: Instruments.indexOf(instrument),
                staff: instrument.Staves.indexOf(staff),
                kind: note.IsGraceNote
                  ? 'grace'
                  : tie && tie.StartNote !== note
                    ? 'tied'
                    : 'note',
                // The library ties the bar before the endings to the first
                // only, and marks the second's note as a tie without a start.
                ...(note.TieStopWithoutStartDirection !== undefined && {
                  tiedIn: true,
                }),
                ornament: voice.OrnamentContainer
                  ? 'trill'
                  : note.TremoloInfo
                    ? 'tremolo'
                    : null,
                rolled: Boolean(voice.Arpeggio),
              },
              note,
            )
          }
        }
      }
    }
  })
  const order = orderOf(display, bars.length)
  return {
    written: {
      notes: [...sources.keys()],
      bars,
      parts,
      ...(order && { order }),
    },
    sources,
  }
}

// The library's playback knows repeats, endings, D.C. and D.S.
function orderOf(
  { Sheet }: OpenSheetMusicDisplay,
  bars: number,
): number[] | undefined {
  function* places() {
    const music = new MusicPartManagerIterator(Sheet)
    for (; !music.EndReached; music.moveToNext()) {
      const { CurrentMeasureIndex: bar, CurrentSourceTimestamp: at } = music
      yield { bar, at: at.RealValue }
    }
  }
  try {
    return barOrder(places(), bars)
  } catch {
    // Without its repeats a piece can still be played.
    return undefined
  }
}

function temposOf(measure: SourceMeasure) {
  const directions = measure.TempoExpressions.map((expression) => {
    const says = expression.InstantaneousTempo as
      InstantaneousTempoExpression | undefined
    const isMark = says?.TempoType === TempoType.metronomeMark
    return {
      at: expression.AbsoluteTimestamp.RealValue,
      mark: isMark ? says.TempoInQuarterNotesPerMinute : null,
      words:
        says?.TempoType === TempoType.inst
          ? {
              tempo: says.TempoInBpm,
              usual: InstantaneousTempoExpression.getDefaultValueForInstTempo(
                says.InstTempo,
              ),
            }
          : null,
      onlyHeard: !says && !expression.ContinuousTempo,
    }
  })
  return tempoChanges(directions, measure.TempoInBPM)
}

// Null where it goes on as before.
function meterOf(
  measure: SourceMeasure,
  staff: number,
): WrittenBar['meter'] | null {
  const given = measure.FirstInstructionsStaffEntries[
    staff
  ]?.Instructions.findLast((each) => each instanceof RhythmInstruction)
  if (!(given instanceof RhythmInstruction)) return null
  const { Rhythm, NumeratorGroups: groups } = given
  const { Numerator: beats, Denominator: unit } = Rhythm
  if (!(beats > 0 && unit > 0)) return null
  return { beats, unit, ...(groups && { groups: [...groups] }) }
}

function stepOf({ Pitch: pitch }: Note): number {
  // The library counts octaves from three below the usual number.
  return (pitch.Octave + 3) * 7 + (LETTERS[pitch.FundamentalNote] ?? 0)
}
