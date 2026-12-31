import { useEffect, useRef, useState } from 'react'
import { cx } from '../../shared/ui/cx'
import {
  faultText,
  spotNames,
  strayNames,
  type PageResult,
} from '../practice/reading'
import {
  beatTicks,
  spellInKey,
  staffStep,
  strayHand,
  type Score,
  type Spot,
} from '../theory'
import {
  drawScore,
  eventKey,
  stepY,
  type DrawnScore,
  type DrawnSystem,
} from './drawScore'

// A written page with the player's progress laid over it (PIANO.md §6.8): the
// blue band on the spot to play, green on what has been, an ✕ where a wrong key
// was read, and once it is graded, the mistakes. Default-exported for
// React.lazy, since it brings VexFlow.
//
// Everything laid over is placed in percent of the drawing and sized by its
// width, so the page scales as one.

// index.css
const DONE = 'reading-done'
const MISSED = 'reading-missed'
const GONE = 'reading-gone'
const PAGE_WIDTH = 1100
const BAND_WIDTH = 34

// After this many slips on a spot its notes are named.
const NAME_AFTER = 3

// How far the player is, whoever is following.
export interface PageProgress {
  position: number // the spot the band is on
  wrong: readonly number[]
  slips: number
  // To a beat, which spots were played and which went by. Without them every
  // spot before the position has been played.
  hit?: ReadonlySet<number>
  missed?: ReadonlySet<number>
}

export default function ScorePage({
  score,
  spots,
  follow,
  result,
  gone = 0,
  marked = true,
  minWidth = PAGE_WIDTH,
  barsPerSystem = 4,
}: {
  score: Score
  // Left out for a sample, which nobody plays.
  spots?: readonly Spot[]
  follow?: PageProgress
  result?: PageResult | null
  gone?: number // how many bars have vanished
  marked?: boolean // or nothing is shown of the playing until the result
  minWidth?: number
  barsPerSystem?: number
}) {
  const host = useRef<HTMLDivElement>(null)
  const [drawn, setDrawn] = useState<{ of: Score; layout: DrawnScore } | null>(
    null,
  )

  useEffect(() => {
    const element = host.current
    if (!element) return
    let stale = false
    // Drawn apart and swapped in, so two draws under way can't mix.
    const sheet = document.createElement('div')
    void drawScore(sheet, score, { minWidth, barsPerSystem }).then((layout) => {
      if (stale) return
      element.replaceChildren(sheet)
      setDrawn({ of: score, layout })
    })
    return () => {
      stale = true
    }
  }, [score, minWidth, barsPerSystem])

  const layout = drawn?.of === score ? drawn.layout : null
  useEffect(() => {
    if (layout === null || spots === undefined || follow === undefined) return
    const { position, hit, missed } = follow
    spots.forEach((spot, i) => {
      // The graded page is whole and in ink again: the marks are what matters
      // then.
      const live = marked && !result
      const done = live && (hit?.has(i) ?? i < position)
      const late = live && (missed?.has(i) ?? false)
      const hidden = !result && spot.bar < gone
      for (const { hand, event } of spot.notes) {
        const parts = layout.parts.get(eventKey(spot.bar, hand, event))
        parts?.forEach((part) => {
          part.classList.toggle(DONE, done)
          part.classList.toggle(MISSED, late)
          part.classList.toggle(GONE, hidden)
        })
      }
    })
  }, [layout, spots, follow, result, gone, marked])

  return (
    <div className="@container relative">
      <div
        ref={host}
        role="img"
        aria-label="A page of sheet music"
        className="text-slate-800"
      />
      {layout !== null &&
        spots !== undefined &&
        follow !== undefined &&
        (marked || result) && (
          <Overlay
            layout={layout}
            score={score}
            spots={spots}
            follow={follow}
            result={result ?? null}
          />
        )}
    </div>
  )
}

function systemOf(layout: DrawnScore, bar: number): DrawnSystem | undefined {
  return layout.systems.find(
    (s) => bar >= s.firstBar && bar < s.firstBar + s.bars,
  )
}

function spotX(layout: DrawnScore, spot: Spot): number {
  const [first] = spot.notes
  if (first === undefined) return 0
  return layout.x.get(eventKey(spot.bar, first.hand, first.event)) ?? 0
}

function Overlay({
  layout,
  score,
  spots,
  follow,
  result,
}: {
  layout: DrawnScore
  score: Score
  spots: readonly Spot[]
  follow: PageProgress
  result: PageResult | null
}) {
  const place = (x: number, y: number) => ({
    left: `${(100 * x) / layout.width}%`,
    top: `${(100 * y) / layout.height}%`,
  })
  const text = (size: number) => ({
    fontSize: `${(100 * size) / layout.width}cqw`,
  })
  if (result !== null) {
    return (
      <>
        {marks(layout, score, spots, result).map((mark) => (
          <span
            key={mark.key}
            style={{ ...place(mark.x, mark.y), ...text(TAG_SIZE) }}
            className={cx(
              'absolute -translate-x-1/2 -translate-y-1/2 rounded-[0.4em] px-[0.4em] py-[0.1em] font-extrabold leading-tight whitespace-nowrap',
              mark.miss
                ? 'bg-red-100 text-red-700'
                : 'bg-amber-100 text-amber-800',
            )}
          >
            {mark.text}
          </span>
        ))}
      </>
    )
  }

  const spot = spots[follow.position]
  const system = spot && systemOf(layout, spot.bar)
  if (spot === undefined || system === undefined) return null
  const x = spotX(layout, spot)
  const top = system.top + 14
  const bottom = system.bottom - 14
  return (
    <>
      <span
        aria-hidden
        style={{
          ...place(x - BAND_WIDTH / 2, top),
          width: `${(100 * BAND_WIDTH) / layout.width}%`,
          height: `${(100 * (bottom - top)) / layout.height}%`,
        }}
        className="absolute rounded-lg border-b-4 border-sky-700 bg-sky-400/25"
      />
      {follow.wrong.map((midi) => {
        const hand = strayHand(midi, spot)
        const step = staffStep(spellInKey(midi, score.signature))
        // Next to the note rather than on it, where the two would overlap.
        const close = spot.notes.some(
          (entry) =>
            entry.hand === hand && Math.abs(staffStep(entry.note) - step) <= 2,
        )
        const y = Math.min(
          bottom - 8,
          Math.max(top + 8, stepY(system, hand, step)),
        )
        return (
          <span
            key={midi}
            aria-hidden
            style={{ ...place(x + (close ? 18 : 0), y), ...text(20) }}
            className="absolute -translate-x-1/2 -translate-y-1/2 font-extrabold leading-none text-red-600"
          >
            ✕
          </span>
        )
      })}
      {follow.slips >= NAME_AFTER && (
        <span
          style={{ ...place(x, top + 4), ...text(17) }}
          className="absolute -translate-x-1/2 -translate-y-1/2 rounded-[0.35em] bg-sky-700 px-[0.45em] py-[0.05em] font-extrabold whitespace-nowrap text-white"
        >
          {spotNames(spot)}
        </span>
      )}
    </>
  )
}

interface Mark {
  key: string
  x: number
  y: number
  text: string
  miss: boolean
}

const TAG_SIZE = 14
const LANE = 21
const CHAR_WIDTH = 7.6
const TAG_PADDING = 12
// How far along from its note a tag may sit to miss the one before it.
const DRIFT = 26

// The graded page's marks: wrong keys above the system, rhythm below it, each
// in two lanes. Where one doesn't fit its sign stands alone, and where even that
// doesn't, the counts under the page still have it.
function marks(
  layout: DrawnScore,
  score: Score,
  spots: readonly Spot[],
  { misread, faults }: PageResult,
): Mark[] {
  const beat = beatTicks(score.time)
  const wanted = [
    ...misread.map(({ spot, wrong }) => ({
      spot,
      miss: true,
      sign: '✕',
      text: strayNames(wrong, score.signature),
    })),
    ...faults.map((fault) => ({
      spot: fault.spot,
      miss: false,
      sign: fault.kind === 'stop' ? '⏱' : '♩',
      text: faultText(fault, beat),
    })),
  ]
  const lanes = new Map<string, number>() // where each lane is free from
  return wanted.flatMap(({ spot: index, miss, sign, text }): Mark[] => {
    const spot = spots[index]
    const system = spot && systemOf(layout, spot.bar)
    if (spot === undefined || system === undefined) return []
    const note = spotX(layout, spot)
    for (const label of [`${sign} ${text}`, sign]) {
      const half = (label.length * CHAR_WIDTH + TAG_PADDING) / 2
      const wish = Math.min(layout.width - half, Math.max(half, note))
      for (const lane of [0, 1]) {
        const id = `${system.firstBar}:${miss}:${lane}`
        const x = Math.max(wish, (lanes.get(id) ?? 0) + half)
        if (x - wish > DRIFT || x + half > layout.width) continue
        lanes.set(id, x + half + 4)
        const inset = 13 + lane * LANE
        return [
          {
            key: `${miss}:${index}`,
            x,
            y: miss ? system.top + inset : system.bottom - inset,
            text: label,
            miss,
          },
        ]
      }
    }
    return []
  })
}
