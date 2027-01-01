import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from 'react'
import {
  barNumber,
  barsShown,
  fingerNotes,
  fingersToDraw,
  inBars,
  inLoop,
  isCut,
  jumpAhead,
  nearestWritten,
  onKeyboard,
  pageBar,
  playsStaff,
  struckTies,
  troubleToShow,
  type BarMark,
  type BarRange,
  type FingerNumber,
  type Hands,
  type KeyRange,
  type PieceSpot,
  type PlayedPiece,
  type ScoreContent,
  type TroubleNote,
  type WrittenNote,
  type WrittenPiece,
} from '../practice/pieces'
import { spellInKey, spellSignatureTonic, staffStep } from '../theory'
import { isBeat } from '../practice/beat'
import { EARLY_LATE_MS } from '../practice/tolerances'
import { cx } from '../../shared/ui/cx'
import type { PieceSession } from '../store/piecesStore'
import { Engraving, type Box } from './engrave'
import { LoopEnds } from './LoopEnds'
import { placeOfEnd } from './loopPlace'

// index.css
const DONE = 'reading-done'
const MISSED = 'reading-missed'
const LEFT_OUT = 'piece-left-out'

const BAND_PADDING = 9
// How far the band reaches past the staves, or past a note beyond them.
const BAND_REACH = 14
// The same past a finger number.
const FINGER_REACH = 5
// How far from a note a tap is still meant for it: half a thumb's width.
const TAP_REACH = 30
// How far a bar can be tapped past its staves, which reaches ledger lines too.
const BAR_REACH = 30
const REDRAW_AFTER_MS = 150
// Where the line being played is put, down from the top of what is in sight.
const LINE_AT = 0.18
// What is around the bars to come: their card's frame and heading, and the space
// to what is next to it.
const AHEAD_FRAME = 48
const AHEAD_SPACE = 8
// Smaller than this nobody can read it.
const AHEAD_LEAST = 0.45

// Notes as large as the page has room for, from a phone to a wide screen.
const zoomFor = (width: number) => Math.min(1.5, Math.max(0.7, width / 850))

// A piece's score with the player's progress laid over it (PIANO.md §6.9): the
// blue band on what to play now, green on what has been, an ✕ where a wrong key
// would be written. Behind the notes that go wrong often a red patch, if that is
// asked for. Over the bars, an ✕ on those slipped on, and a veil on those
// outside a loop. While `onPickBar` is there they can be picked, while
// `onMoveLoop` is, the ends of the loop dragged, and while `onTapNote` is, a note
// tapped to put in its finger number, with an orange ring for as long as that
// takes. It scrolls `scroller` to keep the band in sight.
// Default-exported for React.lazy, since it brings the score library.
export default function PieceSheet({
  content,
  part,
  session,
  bars,
  marks,
  fingers,
  trouble,
  ringed,
  earlyLate,
  straightOn,
  playable,
  picked,
  onPickBar,
  onMoveLoop,
  onTapNote,
  scroller,
  onDrawn,
  onFail,
}: {
  content: ScoreContent
  part: number | null
  session: PieceSession | null
  bars: BarRange
  marks: readonly BarMark[]
  fingers: readonly FingerNumber[]
  trouble: readonly TroubleNote[] // to be shown
  ringed: WrittenNote | null
  earlyLate: boolean // say which each note was
  straightOn: boolean // a loop in time has no count-in
  playable: boolean // without a keyboard there is no band to follow
  picked: number | null // the first of two bars
  onPickBar: ((bar: number) => void) | null
  onMoveLoop: ((loop: BarRange) => void) | null
  // Null for a tap that is near none.
  onTapNote: ((note: WrittenNote | null) => void) | null
  scroller: RefObject<HTMLElement | null>
  onDrawn: (written: WrittenPiece) => void
  onFail: () => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const [engraving, setEngraving] = useState<Engraving | null>(null)
  const [width, setWidth] = useState(0)
  // Counts the drawings, since each has new elements to mark.
  const [drawing, setDrawing] = useState(0)
  // The loop while an end of it is being dragged.
  const [dragged, setDragged] = useState<BarRange | null>(null)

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

  // The ring moves on as its number is drawn, and which of the two notes keeps its
  // place on the screen makes no difference.
  const ring = useRef(ringed)
  useLayoutEffect(() => {
    ring.current = ringed
  })
  useLayoutEffect(() => {
    if (engraving === null || width === 0) return
    const view = scroller.current
    const place = () => (ring.current && engraving.head(ring.current)?.top) ?? 0
    const [scrolled, before] = [view?.scrollTop ?? 0, place()]
    const { notes, bars } = engraving.written
    const own = notes.filter((note) => part === null || note.part === part)
    try {
      const toDraw = fingersToDraw(fingers, { notes: own, bars })
      engraving.draw(part, zoomFor(width), toDraw)
    } catch {
      onFail()
      return
    }
    // The page was empty for a moment, which takes it back to its top. And a
    // number can make a line above taller.
    if (view !== null) view.scrollTop = scrolled + place() - before
    setDrawing((n) => n + 1)
  }, [engraving, part, width, fingers, scroller, onFail])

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
  const piece = session?.piece
  const { from, to, start, end } = bars
  const now = spot?.bar ?? Infinity
  const reached = session === null ? 0 : spot === undefined ? Infinity : spot.at
  useEffect(() => {
    if (drawn === null) return
    // A chord is drawn as one, so it is green when any of its notes is.
    const played = new Map<Element, boolean>()
    const leftOut = new Map<Element, boolean>()
    for (const note of drawn.written.notes) {
      const element = drawn.element(note)
      if (element === undefined) continue
      played.set(element, false)
      leftOut.set(element, !playsStaff(hands, note.staff))
    }
    const shown = piece ? barsShown(piece, now) : () => false
    for (const note of piece?.notes ?? []) {
      const element = drawn.element(note)
      if (element === undefined || !shown(note.bar)) continue
      const mine =
        playsStaff(own, note.staff) &&
        (piece?.order !== null ||
          inLoop(note, { from, to, start, end }, piece.bars)) &&
        (range === undefined || onKeyboard(note.midi, range))
      const done = mine && note.at < reached - 1e-6
      played.set(element, done || (played.get(element) ?? false))
    }
    // In time a note may go by, so each says for itself how it went.
    const missed = new Set<Element>()
    if (judged !== null) {
      for (const element of played.keys()) played.set(element, false)
      spots?.forEach(({ bar, notes }, i) => {
        if (!shown(bar)) return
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
    for (const note of drawn.written.notes) {
      const out = !playsStaff(hands, note.staff)
      for (const element of drawn.fingerElements(note)) {
        element.classList.toggle(LEFT_OUT, out)
      }
    }
  }, [
    drawn,
    drawing,
    reached,
    now,
    piece,
    range,
    own,
    hands,
    from,
    to,
    start,
    end,
    judged,
    spots,
  ])

  const tap = (event: MouseEvent) => {
    const { target, clientX, clientY } = event
    const corner = host.current?.getBoundingClientRect()
    if (onTapNote === null || drawn === null || !corner) return
    // What lies over the score is no part of it.
    const isOver = '[data-loop-end], [data-ahead], button'
    if (target instanceof Element && target.closest(isOver)) return
    const at = { x: clientX - corner.left, y: clientY - corner.top }
    const { notes } = drawn.written
    const among = notes.filter((note) => part === null || note.part === part)
    onTapNote(drawn.noteNear(fingerNotes(among), at, TAP_REACH))
  }

  return (
    <div className="relative min-h-full" onClick={tap}>
      {playable &&
        drawn !== null &&
        session !== null &&
        spots?.length !== 0 && (
          <BarsAhead
            key={`ahead ${drawing}`}
            wraps={session.clock === null || straightOn}
            engraving={drawn}
            session={session}
            bars={bars}
            hands={hands}
            now={spot?.bar ?? spots?.at(-1)?.bar ?? 0}
            scroller={scroller}
          />
        )}
      <div ref={host} role="img" aria-label="The score" />
      {drawn !== null && (
        <Trouble
          key={`trouble ${drawing}`}
          engraving={drawn}
          part={part}
          hands={hands}
          range={range}
          piece={piece}
          trouble={trouble}
          now={playable ? (spot?.notes ?? []) : []}
        />
      )}
      {drawn !== null && (
        <Bars
          key={`bars ${drawing}`}
          engraving={drawn}
          piece={piece ?? null}
          bars={dragged ?? bars}
          marks={marks}
          picked={picked}
          onPick={onPickBar}
        />
      )}
      {drawn !== null && session !== null && (
        <Missed key={`missed ${drawing}`} engraving={drawn} session={session} />
      )}
      {playable && earlyLate && drawn !== null && session !== null && (
        <EarlyLate
          key={`timing ${drawing}`}
          engraving={drawn}
          session={session}
          own={hands !== 'both'}
        />
      )}
      {playable && drawn !== null && spot !== undefined && session !== null && (
        <Band
          key={drawing}
          engraving={drawn}
          spot={spot}
          fifths={
            drawn.written.bars[pageBar(session.piece, spot.bar)]?.fifths ?? 0
          }
          own={hands !== 'both'}
          wrong={session.follow.wrong}
          still={ringed !== null}
          scroller={scroller}
        />
      )}
      {drawn !== null && ringed !== null && (
        <Ring
          key={`ring ${drawing}`}
          engraving={drawn}
          note={ringed}
          scroller={scroller}
        />
      )}
      {drawn !== null && piece !== undefined && onMoveLoop !== null && (
        <LoopEnds
          key={`ends ${drawing}`}
          engraving={drawn}
          piece={piece}
          loop={dragged ?? bars}
          host={host}
          onDrag={setDragged}
          onMove={(loop) => {
            setDragged(null)
            onMoveLoop(loop)
          }}
        />
      )}
    </div>
  )
}

interface Ahead {
  bar: number // by the order of playing
  page: number
  box: Box // of the drawing
  scale: number
  top: number // from the top of what is in sight
}

// A look at the bars to come where the music goes to a line that is out of sight:
// a page that only turns when they are due can't be read ahead. It is there from
// the bar before, in whatever room the line being played leaves, and as long as
// the first of them is played, while the page has moved and the eye goes back to it.
function BarsAhead({
  engraving,
  session,
  bars,
  hands,
  now,
  wraps,
  scroller,
}: {
  engraving: Engraving
  session: PieceSession
  bars: BarRange
  hands: Hands
  now: number
  wraps: boolean // a loop goes back without being counted in on its first line
  scroller: RefObject<HTMLElement | null>
}) {
  const [ahead, setAhead] = useState<Ahead | null>(null)
  const { piece, spots, clock } = session
  const { from, to } = bars
  // What was worked out for a bar holds as long as that does.
  const [wrapped, setWrapped] = useState(wraps)
  if (wrapped !== wraps) {
    setWrapped(wraps)
    setAhead(null)
  }
  useLayoutEffect(() => {
    const view = scroller.current
    if (view === null) return
    setAhead((shown) =>
      shown?.bar === now
        ? stillClear(engraving, piece, hands, view, now, shown)
        : aheadOf(
            engraving,
            session,
            wraps ? { from, to } : null,
            hands,
            view,
            now,
          ),
    )
    // Not at every note, only at every bar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engraving, piece, spots, from, to, wraps, hands, now, scroller])

  const { picture } = engraving
  // The count-in is somewhere else to look, and gives the time to.
  if (ahead === null || picture === null) return null
  if (clock !== null && clock.phase !== 'playing') return null
  picture.id ||= 'piece-score'
  const { left, right, top, bottom } = ahead.box
  const [width, height] = [right - left, bottom - top]
  return (
    <div aria-hidden className="sticky top-0 z-10 h-0">
      <div
        data-ahead={ahead.page}
        style={{ top: ahead.top }}
        className="absolute left-1/2 -translate-x-1/2 rounded-xl border-2 border-sky-700 bg-white px-2 pt-1 pb-2 shadow-lg"
      >
        <b className="block text-sm leading-6 text-sky-800">
          Next: bar {barNumber(engraving.written.bars, ahead.page)}
        </b>
        <svg
          className="piece-ahead block"
          width={width * ahead.scale}
          height={height * ahead.scale}
          viewBox={`${left} ${top} ${width} ${height}`}
        >
          <use href={`#${picture.id}`} />
        </svg>
      </div>
    </div>
  )
}

// The line a bar is on, from the top of what is in sight once the page has gone
// to it.
function lineInSight(
  engraving: Engraving,
  page: number,
  hands: Hands,
  view: HTMLElement,
): { top: number; bottom: number; scrolled: number } | null {
  const box = engraving.bar(page)
  if (box === null) return null
  const note = engraving.written.notes.find(
    ({ bar, staff }) => bar === page && playsStaff(hands, staff),
  )
  const staves = note && engraving.staves(note, hands !== 'both')
  const fingers = note && engraving.fingersOnLine(note, hands !== 'both')
  const top = staves?.top ?? box.top
  const bottom = staves?.bottom ?? box.bottom
  const most = view.scrollHeight - view.clientHeight
  const wanted = scrollFor(top, fingers?.top, view)
  const scrolled = Math.max(0, Math.min(most, wanted))
  return {
    top: Math.min(top - BAR_REACH, fingers?.top ?? Infinity) - scrolled,
    bottom:
      Math.max(bottom + BAR_REACH, fingers?.bottom ?? -Infinity) - scrolled,
    scrolled,
  }
}

// How far down the page goes for a line, given the tops of its staves and of its
// finger numbers, which are to be seen as well.
const scrollFor = (
  staves: number,
  fingers: number | undefined,
  view: HTMLElement,
): number =>
  Math.min(
    staves - view.clientHeight * LINE_AT,
    (fingers ?? Infinity) - FINGER_REACH,
  )

function aheadOf(
  engraving: Engraving,
  { piece, spots }: PieceSession,
  loop: BarRange | null,
  hands: Hands,
  view: HTMLElement,
  now: number,
): Ahead | null {
  const all = engraving.written.bars
  const loops =
    loop !== null && (loop.from > 0 || loop.to < all.length - 1 || isCut(loop))
  const withNotes = new Set(spots.map(({ bar }) => bar))
  const bar = jumpAhead(
    piece,
    now,
    (each) => withNotes.has(each),
    loops ? loop : null,
  )
  const line = lineInSight(engraving, pageBar(piece, now), hands, view)
  if (bar === null || line === null) return null
  const page = pageBar(piece, bar)
  const first = engraving.bar(page)
  if (first === null) return null
  const inSight =
    first.top >= line.scrolled &&
    first.bottom <= line.scrolled + view.clientHeight
  if (inSight) return null

  const room = {
    above: line.top,
    below: view.clientHeight - line.bottom,
  }
  const below = room.below >= room.above
  const height = Math.max(room.above, room.below) - AHEAD_FRAME - AHEAD_SPACE
  const width = view.clientWidth - AHEAD_FRAME
  // The one after it as well, where that is beside it and fits.
  const second = engraving.bar(page + 1)
  const isNext =
    pageBar(piece, bar + 1) === page + 1 &&
    bar + 1 < piece.bars.length &&
    second?.top === first.top &&
    second.right - first.left <= width
  const box = {
    ...heightOf(engraving, isNext ? [page, page + 1] : [page], hands, first),
    left: first.left,
    right: isNext ? second.right : first.right,
  }
  const scale = Math.min(
    1,
    height / (box.bottom - box.top),
    width / (box.right - box.left),
  )
  if (scale < AHEAD_LEAST) return null
  const takes = (box.bottom - box.top) * scale + AHEAD_FRAME
  return {
    ...{ bar, page, box, scale },
    top: below ? view.clientHeight - takes - AHEAD_SPACE : AHEAD_SPACE,
  }
}

// The staves of these bars in play, with room for the notes above and below.
function heightOf(
  engraving: Engraving,
  pages: readonly number[],
  hands: Hands,
  { top, bottom }: Box,
): { top: number; bottom: number } {
  const [stem, edge] = [engraving.step * 6, engraving.step * 1.5]
  const tops: number[] = []
  const bottoms: number[] = []
  for (const note of engraving.written.notes) {
    if (!pages.includes(note.bar) || !playsStaff(hands, note.staff)) continue
    const around: [Pick<Box, 'top' | 'bottom'> | null, number][] = [
      [engraving.head(note), stem],
      [engraving.finger(note), 0],
      [engraving.staves(note, hands !== 'both'), edge],
    ]
    for (const [part, space] of around) {
      if (part === null) continue
      tops.push(part.top - space)
      bottoms.push(part.bottom + space)
    }
  }
  return tops.length === 0
    ? { top: top - edge, bottom: bottom + edge }
    : { top: Math.min(...tops), bottom: Math.max(...bottoms) }
}

// The page has gone to where the card was looking, which is no use under it.
function stillClear(
  engraving: Engraving,
  piece: PieceSession['piece'],
  hands: Hands,
  view: HTMLElement,
  now: number,
  shown: Ahead,
): Ahead | null {
  const line = lineInSight(engraving, pageBar(piece, now), hands, view)
  const { box, scale, top } = shown
  const bottom = top + (box.bottom - box.top) * scale + AHEAD_FRAME
  return line && (bottom <= line.top || top >= line.bottom) ? shown : null
}

// What there is to see and tap over whole bars.
function Bars({
  engraving,
  piece,
  bars,
  marks,
  picked,
  onPick,
}: {
  engraving: Engraving
  piece: PieceSession['piece'] | null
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
  // Where the loop starts and is over inside a bar.
  const cut = (end: 'start' | 'end') =>
    piece && bars[end] !== undefined
      ? (placeOfEnd(engraving, piece, bars, end)?.x ?? null)
      : null
  const [startsAt, overAt] = onPick === null ? [cut('start'), cut('end')] : []
  return boxes.map((box, bar) => {
    if (box === null) return null
    const { left, right, top, bottom, clear } = box
    const place = {
      left,
      top: top - BAR_REACH,
      width: right - left,
      height: bottom - top + 2 * BAR_REACH,
    }
    const veils: [from: number, to: number][] = []
    if (!inBars(bar, bars)) veils.push([left, right])
    else {
      if (bar === bars.from && startsAt) veils.push([left, startsAt])
      if (bar === bars.to && overAt) veils.push([overAt, right])
    }
    return (
      <Fragment key={bar}>
        {onPick === null &&
          veils.map(([from, to]) => (
            <span
              key={from}
              aria-hidden
              data-veil={bar}
              style={{ ...place, left: from, width: to - from }}
              className="absolute bg-slate-100/65"
            />
          ))}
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

// A patch on each note that goes wrong often, darker and larger on the worst. Under
// the band it has an edge, as the blue takes the red out of it.
function Trouble({
  engraving,
  part,
  hands,
  range,
  piece,
  trouble,
  now,
}: {
  engraving: Engraving
  part: number | null
  hands: Hands
  range: KeyRange | undefined
  piece: PlayedPiece | undefined
  trouble: readonly TroubleNote[]
  now: readonly WrittenNote[] // what the band is on
}) {
  const { notes, bars } = engraving.written
  // Only what the player plays: the app has what is past their keyboard.
  const own = notes.filter(
    (note) =>
      (part === null || note.part === part) &&
      playsStaff(hands, note.staff) &&
      (range === undefined || onKeyboard(note.midi, range)),
  )
  const struck = piece && struckTies(piece)
  const atBand = new Set(now.map((note) => note.page ?? note))
  return troubleToShow(trouble, { notes: own, bars }, struck).map(
    ({ note, worst }) => {
      const head = engraving.head(note)
      if (head === null) return null
      const size = Math.max(engraving.step * (worst ? 6 : 5.2), worst ? 21 : 18)
      return (
        <span
          key={`${note.staff} ${note.at} ${note.midi}`}
          role="img"
          aria-label={`${worst ? 'Goes wrong most' : 'Goes wrong often'}, in bar ${barNumber(bars, note.bar)}`}
          data-trouble={worst ? 'worst' : 'often'}
          style={{
            left: (head.left + head.right) / 2,
            top: (head.top + head.bottom) / 2,
            width: size,
            height: size,
          }}
          className={cx(
            'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-md mix-blend-multiply',
            worst ? 'bg-rose-600/60' : 'bg-rose-500/30',
            atBand.has(note) && 'border-2 border-rose-700',
          )}
        />
      )
    },
  )
}

// An ✕ on each note a beat went past, which red alone doesn't tell.
function Missed({
  engraving,
  session,
}: {
  engraving: Engraving
  session: PieceSession
}) {
  const { piece, spots, follow } = session
  if (!isBeat(follow)) return null
  const shown = barsShown(piece, spots[follow.position]?.bar ?? 0)
  return [...follow.missing].flatMap(([i, keys]) => {
    const spot = spots[i]
    if (spot === undefined || !shown(spot.bar)) return []
    return spot.notes.map((note, k) => {
      const head = keys.includes(note.midi) ? engraving.head(note) : null
      return (
        head && (
          <span
            key={`${i} ${k}`}
            aria-hidden
            data-missed={i}
            style={{
              left: (head.left + head.right) / 2,
              top: (head.top + head.bottom) / 2,
              fontSize: engraving.step * 4,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 font-extrabold leading-none text-red-600"
          >
            ✕
          </span>
        )
      )
    })
  })
}

// Which notes were rushed and which dragged. While the next pass is counted in,
// those of the one before are still there.
function EarlyLate({
  engraving,
  session,
  own,
}: {
  engraving: Engraving
  session: PieceSession
  own: boolean
}) {
  const { spots, follow } =
    (session.clock?.phase === 'counting' ? session.before : null) ?? session
  if (!isBeat(follow)) return null
  const shown = barsShown(session.piece, spots[follow.position]?.bar ?? 0)
  return spots.map((spot, i) => {
    const off = follow.offs.get(i)
    if (off === undefined || Math.abs(off) <= EARLY_LATE_MS) return null
    if (!shown(spot.bar)) return null
    return <Off key={i} {...{ engraving, spot, own }} early={off < 0} />
  })
}

function Off({
  engraving,
  spot,
  own,
  early,
}: {
  engraving: Engraving
  spot: PieceSpot
  own: boolean
  early: boolean
}) {
  // It stays where it was drawn, and measuring is slow.
  const [place] = useState(() => placeOf(engraving, spot, own))
  if (place === null) return null
  return (
    <span
      role="img"
      aria-label={early ? 'Early' : 'Late'}
      data-off={early ? 'early' : 'late'}
      style={{
        left: (place.left + place.right) / 2,
        top: place.bottom + engraving.step * 1.5,
        fontSize: engraving.step * 7.5,
      }}
      className="absolute -translate-x-1/2 -translate-y-1/2 leading-none text-amber-700"
    >
      {early ? '◂' : '▸'}
    </span>
  )
}

function Band({
  engraving,
  spot,
  fifths,
  own,
  wrong,
  still,
  scroller,
}: {
  engraving: Engraving
  spot: PieceSpot
  fifths: number // of its bar
  own: boolean // on its own staff only, with the other hand left out
  wrong: readonly number[]
  still: boolean // the page isn't taken to it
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
  const fingersAbove = place?.fingers && place.fingers.top - place.staves.top
  const wasStill = useRef(still)
  useEffect(() => {
    const box = scroller.current
    const element = band.current
    if (line === undefined || !box || !element) return
    if (still) {
      wasStill.current = true
      return
    }
    const { top, bottom } = element.getBoundingClientRect()
    const view = box.getBoundingClientRect()
    const inSight = top >= view.top && bottom <= view.bottom
    const stays = wasStill.current && inSight
    wasStill.current = false
    if (stays) return
    const staves = box.scrollTop + top - above - view.top
    const fingers =
      fingersAbove === undefined || fingersAbove === null
        ? undefined
        : staves + fingersAbove
    box.scrollTo({ top: scrollFor(staves, fingers, box), behavior: 'smooth' })
  }, [line, above, fingersAbove, still, scroller])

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
        const mark = strayPlace(engraving, spot, fifths, midi)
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

// Around the note whose finger number is being put in. The page is taken to it
// only where it is out of sight.
function Ring({
  engraving,
  note,
  scroller,
}: {
  engraving: Engraving
  note: WrittenNote
  scroller: RefObject<HTMLElement | null>
}) {
  const ring = useRef<HTMLSpanElement>(null)
  const head = engraving.head(note)
  useEffect(() => {
    const box = scroller.current
    const element = ring.current
    if (!box || !element) return
    const { top, bottom } = element.getBoundingClientRect()
    const view = box.getBoundingClientRect()
    if (top >= view.top && bottom <= view.bottom) return
    const staves = engraving.staves(note)
    if (staves === null) return
    const inside = top - view.top - (head?.top ?? 0) + staves.top
    box.scrollTo({
      top: scrollFor(box.scrollTop + inside, undefined, box),
      behavior: 'smooth',
    })
  }, [engraving, note, head?.top, scroller])
  if (head === null) return null
  const size = Math.max(engraving.step * 4.4, 20)
  return (
    <span
      ref={ring}
      aria-hidden
      data-ring={note.midi}
      style={{
        left: (head.left + head.right) / 2,
        top: (head.top + head.bottom) / 2,
        width: size,
        height: size,
      }}
      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-3 border-orange-500 bg-orange-400/20"
    />
  )
}

function placeOf(engraving: Engraving, spot: PieceSpot, own: boolean) {
  const heads = spot.notes.flatMap((note) => engraving.head(note) ?? [])
  const fingers = spot.notes.flatMap((note) => engraving.finger(note) ?? [])
  const [first] = spot.notes
  const staves = first && engraving.staves(first, own)
  if (heads.length === 0 || !staves) return null
  return {
    staves,
    fingers: engraving.fingersOnLine(first, own),
    left: Math.min(...heads.map((h) => h.left)) - BAND_PADDING,
    right: Math.max(...heads.map((h) => h.right)) + BAND_PADDING,
    top: Math.min(
      Math.min(staves.top, ...heads.map((h) => h.top)) - BAND_REACH,
      ...fingers.map((f) => f.top - FINGER_REACH),
    ),
    bottom: Math.max(
      Math.max(staves.bottom, ...heads.map((h) => h.bottom)) + BAND_REACH,
      ...fingers.map((f) => f.bottom + FINGER_REACH),
    ),
  }
}

// Where a wrong key would be written: as many lines and spaces from the nearest
// note to play as it is from it on paper, so it is right under an 8va too.
function strayPlace(
  engraving: Engraving,
  spot: PieceSpot,
  fifths: number,
  midi: number,
) {
  const note = nearestWritten(midi, spot)
  const head = note && engraving.head(note)
  if (!head) return null
  const step = staffStep(spellInKey(midi, spellSignatureTonic(fifths)))
  const away = step - note.step
  // Beside the note rather than on it, where the two would overlap.
  const aside = Math.abs(away) <= 2 ? engraving.step * 3.4 : 0
  return {
    x: (head.left + head.right) / 2 + aside,
    y: (head.top + head.bottom) / 2 - away * engraving.step,
  }
}
