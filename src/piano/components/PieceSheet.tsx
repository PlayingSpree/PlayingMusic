import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react'
import {
  barNumber,
  inBars,
  nearestWritten,
  onKeyboard,
  playsStaff,
  type BarMark,
  type BarRange,
  type PieceSpot,
  type ScoreContent,
  type WrittenPiece,
} from '../practice/pieces'
import { spellInKey, spellSignatureTonic, staffStep } from '../theory'
import { isBeat } from '../practice/beat'
import { cx } from '../../shared/ui/cx'
import type { PieceSession } from '../store/piecesStore'
import { Engraving } from './engrave'

// index.css
const DONE = 'reading-done'
const MISSED = 'reading-missed'
const LEFT_OUT = 'piece-left-out'

const BAND_PADDING = 9
// How far the band reaches past the staves, or past a note beyond them.
const BAND_REACH = 14
// How far a bar can be tapped past its staves, which reaches ledger lines too.
const BAR_REACH = 30
const REDRAW_AFTER_MS = 150

// Notes as large as the page has room for, from a phone to a wide screen.
const zoomFor = (width: number) => Math.min(1.5, Math.max(0.7, width / 850))

// A piece's score with the player's progress laid over it (PIANO.md §6.9): the
// blue band on what to play now, green on what has been, an ✕ where a wrong key
// would be written. Over the bars, an ✕ on those slipped on, and a veil on those
// outside a loop. While `onPickBar` is there they can be picked. It scrolls `scroller` to keep the band in sight.
// Default-exported for React.lazy, since it brings the score library.
export default function PieceSheet({
  content,
  part,
  session,
  bars,
  marks,
  playable,
  picked,
  onPickBar,
  scroller,
  onDrawn,
  onFail,
}: {
  content: ScoreContent
  part: number | null
  session: PieceSession | null
  bars: BarRange
  marks: readonly BarMark[]
  playable: boolean // without a keyboard there is no band to follow
  picked: number | null // the first of two bars
  onPickBar: ((bar: number) => void) | null
  scroller: RefObject<HTMLElement | null>
  onDrawn: (written: WrittenPiece) => void
  onFail: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const [engraving, setEngraving] = useState<Engraving | null>(null)
  const [width, setWidth] = useState(0)
  // Counts the drawings, since each has new elements to mark.
  const [drawing, setDrawing] = useState(0)

  useEffect(() => {
    const element = host.current
    if (!element) return
    let stale = false
    const sheet = document.createElement('div')
    element.replaceChildren(sheet)
    Engraving.load(sheet, content).then(
      (loaded) => {
        if (stale) loaded.destroy()
        else setEngraving(loaded)
      },
      () => {
        if (!stale) onFail()
      },
    )
    return () => {
      stale = true
      setEngraving((loaded) => {
        loaded?.destroy()
        return null
      })
    }
  }, [content, onFail])

  useEffect(() => {
    const element = host.current
    if (!element) return
    let timer: ReturnType<typeof setTimeout> | undefined
    setWidth(element.clientWidth)
    const observer = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(() => setWidth(element.clientWidth), REDRAW_AFTER_MS)
    })
    observer.observe(element)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [])

  useLayoutEffect(() => {
    if (engraving === null || width === 0) return
    try {
      engraving.draw(part, zoomFor(width))
    } catch {
      onFail()
      return
    }
    setDrawing((n) => n + 1)
  }, [engraving, part, width, onFail])

  const drawn = drawing > 0 ? engraving : null
  useEffect(() => {
    if (drawn !== null) onDrawn(drawn.written)
  }, [drawn, onDrawn])

  const follow = session?.follow
  // Waiting, `reached` says it all, and the page isn't gone over at every slip.
  const judged = follow !== undefined && isBeat(follow) ? follow : null
  const spots = session?.spots
  const spot = spots?.[session?.follow.position ?? 0]
  const range = session?.range
  const own = session?.hands ?? 'both'
  const hands = playable ? own : 'both'
  const reached = session === null ? 0 : spot === undefined ? Infinity : spot.at
  useEffect(() => {
    if (drawn === null) return
    // A chord is drawn as one, so it is green when any of its notes is.
    const played = new Map<Element, boolean>()
    const leftOut = new Map<Element, boolean>()
    for (const note of drawn.written.notes) {
      const element = drawn.element(note)
      if (element === undefined) continue
      const asked = playsStaff(hands, note.staff)
      leftOut.set(element, !asked)
      const mine =
        playsStaff(own, note.staff) &&
        note.bar >= bars.from &&
        note.bar <= bars.to &&
        (range === undefined || onKeyboard(note.midi, range))
      const done = mine && note.at < reached - 1e-6
      played.set(element, done || (played.get(element) ?? false))
    }
    // In time a note may go by, so each says for itself how it went.
    const missed = new Set<Element>()
    if (judged !== null) {
      for (const element of played.keys()) played.set(element, false)
      spots?.forEach(({ notes }, i) => {
        for (const note of notes) {
          const element = drawn.element(note)
          if (element === undefined) continue
          if (judged.hit.has(i)) played.set(element, true)
          if (judged.missing.get(i)?.includes(note.midi)) missed.add(element)
        }
      })
    }
    for (const element of played.keys()) {
      element.classList.toggle(MISSED, missed.has(element))
    }
    for (const [element, done] of played) element.classList.toggle(DONE, done)
    for (const [element, out] of leftOut) {
      element.classList.toggle(LEFT_OUT, out)
    }
  }, [
    drawn,
    drawing,
    reached,
    range,
    own,
    hands,
    bars.from,
    bars.to,
    judged,
    spots,
  ])

  return (
    <div className="relative">
      <div ref={host} role="img" aria-label="The score" />
      {drawn !== null && (
        <Bars
          key={`bars ${drawing}`}
          engraving={drawn}
          bars={bars}
          marks={marks}
          picked={picked}
          onPick={onPickBar}
        />
      )}
      {drawn !== null &&
        judged !== null &&
        [...judged.missing].flatMap(([i, keys]) =>
          (spots?.[i]?.notes ?? []).map((note, k) => {
            const head = keys.includes(note.midi) ? drawn.head(note) : null
            return (
              head && (
                <span
                  key={`${i} ${k}`}
                  aria-hidden
                  data-missed={i}
                  style={{
                    left: (head.left + head.right) / 2,
                    top: (head.top + head.bottom) / 2,
                    fontSize: drawn.step * 4,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 font-extrabold leading-none text-red-600"
                >
                  ✕
                </span>
              )
            )
          }),
        )}
      {playable && drawn !== null && spot !== undefined && session !== null && (
        <Band
          key={drawing}
          engraving={drawn}
          spot={spot}
          own={hands !== 'both'}
          wrong={session.follow.wrong}
          scroller={scroller}
        />
      )}
    </div>
  )
}

// What there is to see and tap over whole bars.
function Bars({
  engraving,
  bars,
  marks,
  picked,
  onPick,
}: {
  engraving: Engraving
  bars: BarRange
  marks: readonly BarMark[]
  picked: number | null
  onPick: ((bar: number) => void) | null
}) {
  const { bars: all } = engraving.written
  const [boxes] = useState(() => all.map((_, bar) => engraving.bar(bar)))
  const slipped = new Set(
    marks.filter(({ slips }) => slips > 0).map(({ bar }) => bar),
  )
  const size = engraving.step * 3.2
  return boxes.map((box, bar) => {
    if (box === null) return null
    const { left, right, top, bottom, clear } = box
    const place = {
      left,
      top: top - BAR_REACH,
      width: right - left,
      height: bottom - top + 2 * BAR_REACH,
    }
    return (
      <Fragment key={bar}>
        {onPick === null && !inBars(bar, bars) && (
          <span
            aria-hidden
            data-veil={bar}
            style={place}
            className="absolute bg-slate-100/65"
          />
        )}
        {slipped.has(bar) && (
          <span
            role="img"
            aria-label={`Slipped in bar ${barNumber(all, bar)}`}
            data-mark={bar}
            style={{
              left: (left + right) / 2,
              top: Math.max(size / 2, clear - size * 0.7),
              fontSize: size,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 font-extrabold leading-none text-red-600"
          >
            ✕
          </span>
        )}
        {onPick !== null && (
          <button
            type="button"
            aria-label={`Bar ${barNumber(all, bar)}`}
            aria-pressed={bar === picked}
            style={place}
            className={cx(
              'absolute rounded-lg border-2',
              bar === picked
                ? 'border-sky-700 bg-sky-400/30'
                : 'border-transparent hover:border-sky-700/50 hover:bg-sky-400/15 focus-visible:border-sky-700',
            )}
            onClick={() => onPick(bar)}
          />
        )}
      </Fragment>
    )
  })
}

function Band({
  engraving,
  spot,
  own,
  wrong,
  scroller,
}: {
  engraving: Engraving
  spot: PieceSpot
  own: boolean // on its own staff only, with the other hand left out
  wrong: readonly number[]
  scroller: RefObject<HTMLElement | null>
}) {
  const band = useRef<HTMLSpanElement>(null)
  const [place, setPlace] = useState<ReturnType<typeof placeOf>>(null)
  const measure = useCallback(
    () => placeOf(engraving, spot, own),
    [engraving, spot, own],
  )
  useLayoutEffect(() => setPlace(measure()), [measure])

  // Only when the band has gone to another line, or out of sight: a page that
  // moves with every note can't be read.
  const line = place?.staves.top
  const above = place === null ? 0 : place.top - place.staves.top
  useEffect(() => {
    const box = scroller.current
    const element = band.current
    if (line === undefined || !box || !element) return
    const top = element.getBoundingClientRect().top
    const inside = top - above - box.getBoundingClientRect().top
    box.scrollTo({
      top: box.scrollTop + inside - box.clientHeight * 0.18,
      behavior: 'smooth',
    })
  }, [line, above, scroller])

  if (place === null) return null
  const { top, bottom, left, right } = place
  return (
    <>
      <span
        ref={band}
        aria-hidden
        data-band
        style={{ left, top, width: right - left, height: bottom - top }}
        className="absolute rounded-lg border-b-4 border-sky-700 bg-sky-400/25"
      />
      {wrong.map((midi) => {
        const mark = strayPlace(engraving, spot, midi)
        return (
          mark && (
            <span
              key={midi}
              aria-hidden
              data-stray={midi}
              style={{
                left: mark.x,
                top: Math.min(bottom + 20, Math.max(top - 20, mark.y)),
                fontSize: engraving.step * 4,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 font-extrabold leading-none text-red-600"
            >
              ✕
            </span>
          )
        )
      })}
    </>
  )
}

function placeOf(engraving: Engraving, spot: PieceSpot, own: boolean) {
  const heads = spot.notes.flatMap((note) => engraving.head(note) ?? [])
  const [first] = spot.notes
  const staves = first && engraving.staves(first, own)
  if (heads.length === 0 || !staves) return null
  return {
    staves,
    left: Math.min(...heads.map((h) => h.left)) - BAND_PADDING,
    right: Math.max(...heads.map((h) => h.right)) + BAND_PADDING,
    top: Math.min(staves.top, ...heads.map((h) => h.top)) - BAND_REACH,
    bottom: Math.max(staves.bottom, ...heads.map((h) => h.bottom)) + BAND_REACH,
  }
}

// Where a wrong key would be written: as many lines and spaces from the nearest
// note to play as it is from it on paper, so it is right under an 8va too.
function strayPlace(engraving: Engraving, spot: PieceSpot, midi: number) {
  const note = nearestWritten(midi, spot)
  const head = note && engraving.head(note)
  if (!head) return null
  const fifths = engraving.written.bars[spot.bar]?.fifths ?? 0
  const step = staffStep(spellInKey(midi, spellSignatureTonic(fifths)))
  const away = step - note.step
  // Beside the note rather than on it, where the two would overlap.
  const aside = Math.abs(away) <= 2 ? engraving.step * 3.4 : 0
  return {
    x: (head.left + head.right) / 2 + aside,
    y: (head.top + head.bottom) / 2 - away * engraving.step,
  }
}
