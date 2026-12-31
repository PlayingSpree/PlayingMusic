// The two ends of a loop on the score, to be dragged from note to note
// (PIANO.md §6.9).

import { useRef, type PointerEvent, type RefObject } from 'react'
import { cx } from '../../shared/ui/cx'
import {
  barNumber,
  endOf,
  loopEnds,
  loopStarts,
  startOf,
  type BarRange,
  type PlayedPiece,
} from '../practice/pieces'
import { loopEndNamed } from './barWords'
import type { Engraving } from './engrave'
import { placeOfEnd, type LoopEndName, type Place } from './loopPlace'

const SAME = 1e-6
// A thumb's.
const GRIP = 44

export function LoopEnds({
  engraving,
  piece,
  loop,
  host,
  onDrag,
  onMove,
}: {
  engraving: Engraving
  piece: PlayedPiece
  loop: BarRange // as it is dragged
  host: RefObject<HTMLElement | null>
  onDrag: (loop: BarRange | null) => void // null when it is called off
  onMove: (loop: BarRange) => void
}) {
  const ends = { engraving, piece, loop, host, onDrag, onMove }
  return (
    <>
      <LoopEnd {...ends} end="start" />
      <LoopEnd {...ends} end="end" />
    </>
  )
}

interface Drag {
  places: readonly { loop: BarRange; place: Place }[]
  // From the finger to the middle of the line it moves.
  dx: number
  dy: number
  moved: BarRange | null
}

function LoopEnd({
  engraving,
  piece,
  loop,
  host,
  end,
  onDrag,
  onMove,
}: Parameters<typeof LoopEnds>[0] & { end: LoopEndName }) {
  const drag = useRef<Drag | null>(null)
  const { notes, bars } = piece
  const place = placeOfEnd(engraving, piece, loop, end)
  if (place === null) return null
  const { x, top, bottom } = place
  const others = () =>
    (end === 'start' ? loopStarts : loopEnds)(notes, bars, loop)
  const where = (each: BarRange) =>
    (end === 'start' ? startOf : endOf)(bars, each)

  const pointAt = ({ clientX, clientY }: PointerEvent) => {
    const corner = host.current?.getBoundingClientRect()
    return {
      x: clientX - (corner?.left ?? 0),
      y: clientY - (corner?.top ?? 0),
    }
  }

  const grab = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const point = pointAt(event)
    drag.current = {
      places: others().flatMap((each) => {
        const place = placeOfEnd(engraving, piece, each, end)
        return place === null ? [] : [{ loop: each, place }]
      }),
      dx: x - point.x,
      dy: (top + bottom) / 2 - point.y,
      moved: null,
    }
  }

  // The nearest place on the nearest line.
  const move = (event: PointerEvent) => {
    const { current } = drag
    if (current === null) return
    const point = pointAt(event)
    const [atX, atY] = [point.x + current.dx, point.y + current.dy]
    const [nearest] = current.places
      .map(({ loop, place }) => ({
        loop,
        down: Math.max(place.top - atY, 0, atY - place.bottom),
        along: Math.abs(place.x - atX),
      }))
      .toSorted((a, b) => a.down - b.down || a.along - b.along)
    if (!nearest || where(nearest.loop) === where(current.moved ?? loop)) return
    current.moved = nearest.loop
    onDrag(nearest.loop)
  }

  const letGo = () => {
    const moved = drag.current?.moved
    drag.current = null
    if (moved) onMove(moved)
  }

  const callOff = () => {
    drag.current = null
    onDrag(null)
  }

  const step = (by: -1 | 1) => {
    const now = where(loop)
    const next =
      by < 0
        ? others().findLast((each) => where(each) < now - SAME)
        : others().find((each) => where(each) > now + SAME)
    if (next) onMove(next)
  }

  const isStart = end === 'start'
  const reach = isStart ? [x - GRIP, x] : [x, x + GRIP]
  const fingers = engraving.fingersNear(
    isStart ? loop.from : loop.to,
    ...(reach as [number, number]),
  )
  const under = Math.max(bottom, fingers?.bottom ?? 0)
  return (
    <>
      <span
        aria-hidden
        style={{ left: x, top: top - 6, height: under - top + 12 }}
        className="pointer-events-none absolute w-[3px] -translate-x-1/2 rounded-full bg-sky-700"
      />
      <span
        role="slider"
        tabIndex={0}
        aria-label={isStart ? 'Start of the loop' : 'End of the loop'}
        aria-valuemin={barNumber(bars, 0)}
        aria-valuemax={barNumber(bars, bars.length - 1)}
        aria-valuenow={barNumber(bars, isStart ? loop.from : loop.to)}
        aria-valuetext={`Bar ${loopEndNamed(bars, loop, end)}`}
        data-loop-end={end}
        style={{
          // Each on its own side, so that they never cover one another.
          left: Math.max(0, isStart ? x - GRIP : x),
          top: under,
          width: GRIP,
          // Or the page could be scrolled sideways.
          maxWidth: `calc(100% - ${x}px)`,
          height: GRIP,
        }}
        className={cx(
          'group absolute flex cursor-ew-resize touch-none items-start pt-1.5 outline-none select-none',
          isStart ? 'justify-end' : 'justify-start',
        )}
        onPointerDown={grab}
        onPointerMove={move}
        onPointerUp={letGo}
        onPointerCancel={callOff}
        onKeyDown={(event) => {
          const by = { ArrowLeft: -1, ArrowRight: 1 } as const
          const { key } = event
          if (key !== 'ArrowLeft' && key !== 'ArrowRight') return
          event.preventDefault()
          step(by[key])
        }}
      >
        <span
          aria-hidden
          className={cx(
            'flex size-7 items-center justify-center bg-sky-700 text-xs leading-none text-white group-focus-visible:ring-4 group-focus-visible:ring-sky-400/60',
            isStart
              ? 'rounded-full rounded-tr-none'
              : 'rounded-full rounded-tl-none',
          )}
        >
          ↔
        </span>
      </span>
    </>
  )
}
