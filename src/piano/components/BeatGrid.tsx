import type { Hand } from '../theory'
import {
  playLabels,
  type HandMark,
  type HandState,
  type MomentMark,
  type Part,
  type ShapePart,
} from '../practice/course'
import type { Position } from '../store/courseStore'
import { cx } from '../../shared/ui/cx'

// One bar of a rhythm (PIANO.md §6.11): a row for each hand over the counts, the
// beat lit as it goes by, and what came of each note. The marks differ in shape,
// so none of it needs color.

const STATE: Record<
  Exclude<HandState, 'waiting'>,
  { mark: string; word: string; cell: string; text: string }
> = {
  on: {
    mark: '✓',
    word: 'on time',
    cell: 'border-primary bg-primary-tint',
    text: 'text-primary-light',
  },
  early: {
    mark: '◀',
    word: 'early',
    cell: 'border-warn border-dashed bg-warn-tint',
    text: 'text-warn',
  },
  late: {
    mark: '▶',
    word: 'late',
    cell: 'border-warn border-dashed bg-warn-tint',
    text: 'text-warn',
  },
  missed: {
    mark: '✕',
    word: 'missed',
    cell: 'border-danger bg-danger-tint',
    text: 'text-danger',
  },
}

const AFTER_COUNT: Record<number, string> = { 0.5: '&', 0.25: '·', 0.75: '·' }

// Columns to a count: as few as show every note, and the & of each beat in 4/4
// and 3/4 whether anything falls on it or not.
function columnsPerCount({ bar }: Position): number {
  const least = bar.meter.unit === 4 ? 2 : 1
  return (
    [1, 2, 4].find(
      (n) =>
        n >= least && bar.notes.every(({ at }) => Number.isInteger(at * n)),
    ) ?? 4
  )
}

export function BeatGrid({ position }: { position: Position }) {
  const { bar, count, marks, strays } = position
  const per = columnsPerCount(position)
  const columns = Array.from(
    { length: bar.meter.counts * per },
    (_, i) => i / per,
  )
  const rows: { hand: Hand; label: string }[] = [
    { hand: 'rh', label: 'Right' },
    { hand: 'lh', label: 'Left' },
  ]
  const lit = (at: number) => Math.floor(at) === count
  return (
    <div
      className="grid w-full gap-x-0.5 gap-y-1 sm:gap-x-1"
      style={{
        gridTemplateColumns: `3rem repeat(${columns.length}, minmax(0, 1fr))`,
      }}
    >
      <span />
      {columns.map((at) => (
        <span
          key={at}
          className={cx(
            'flex h-8 items-center justify-center rounded-md tabular-nums',
            Number.isInteger(at) ? 'text-base sm:text-lg' : 'text-sm',
            lit(at)
              ? 'bg-ink font-extrabold text-surface'
              : 'font-semibold text-ink-muted',
          )}
        >
          {Number.isInteger(at) ? at + 1 : AFTER_COUNT[at % 1]}
        </span>
      ))}
      {rows.map(({ hand, label }) => (
        <Row
          key={hand}
          hand={hand}
          label={label}
          columns={columns}
          marks={marks}
          part={bar.part}
          freeFrom={hand === 'rh' ? (bar.freeFrom ?? Infinity) : Infinity}
          lit={lit}
          worded={columns.length <= MOST_WORDED}
        />
      ))}
      <span />
      {columns.map((at) => (
        <span
          key={at}
          className="h-5 text-center text-sm font-extrabold leading-5 text-danger"
        >
          {strayAt(strays, at, 1 / per)}
        </span>
      ))}
    </div>
  )
}

function strayAt(
  strays: Position['strays'],
  at: number,
  width: number,
): string {
  const here = strays.filter((s) => s.count >= at && s.count < at + width)
  if (here.some(({ kind }) => kind === 'wrong')) return '✕'
  return here.length > 0 ? '+' : ''
}

// With more columns than this a word doesn't fit in one, even on a wide screen.
const MOST_WORDED = 8

const isApps = (part: Part, hand: Hand) =>
  part === 'none' || (part === 'right' && hand === 'lh')

function Row({
  hand,
  label,
  columns,
  marks,
  part,
  freeFrom,
  lit,
  worded,
}: {
  hand: Hand
  label: string
  columns: readonly number[]
  marks: readonly MomentMark[]
  part: Part
  freeFrom: number
  lit: (at: number) => boolean
  worded: boolean
}) {
  const app = isApps(part, hand)
  return (
    <>
      <span className="flex flex-col justify-center leading-tight">
        <b className={app ? 'text-ink-muted' : 'text-ink'}>{label}</b>
        <span className="text-[11px] text-ink-muted">
          {app ? 'the app' : 'you'}
        </span>
      </span>
      {columns.map((at) => {
        const mark = marks.find(({ count }) => count === at)?.[hand] ?? null
        return (
          <Cell
            key={at}
            mark={mark}
            hand={hand}
            app={app}
            free={at >= freeFrom && Number.isInteger(at)}
            lit={lit(at)}
            worded={worded}
          />
        )
      })}
    </>
  )
}

function Cell({
  mark,
  hand,
  app,
  free,
  lit,
  worded,
}: {
  mark: HandMark | null
  hand: Hand
  app: boolean
  free: boolean // the player's own to fill
  lit: boolean
  worded: boolean
}) {
  const state =
    mark === null || app || mark.state === 'waiting' ? null : STATE[mark.state]
  return (
    <span
      className={cx(
        'flex h-[68px] min-w-0 flex-col items-center justify-center gap-1 overflow-hidden rounded-md border-2 sm:rounded-lg',
        mark === null
          ? cx('border-transparent', lit ? 'bg-track' : 'bg-card/60')
          : state !== null
            ? state.cell
            : cx(
                app ? 'border-muted-border' : 'border-ink-soft',
                lit ? 'bg-track' : 'bg-card',
              ),
      )}
    >
      {mark === null && free && (
        <span aria-hidden className="text-ink-muted">
          {FREE}
        </span>
      )}
      {mark !== null && (
        <>
          {typeof mark.play === 'string' ? (
            <ShapeDots part={mark.play} dim={app} />
          ) : (
            <b
              className={cx(
                'flex flex-col-reverse text-center text-sm',
                mark.play.length > 1 && 'leading-[13px]',
                app ? 'text-ink-muted' : 'text-ink',
              )}
            >
              {/* Notes together stand as they do on a staff, the lowest below. */}
              {playLabels(mark.play, mark.chord, hand).map((name) => (
                <span key={name}>{mark.optional ? `(${name})` : name}</span>
              ))}
            </b>
          )}
          <span
            className={cx(
              'h-4 whitespace-nowrap text-sm font-extrabold leading-4',
              state?.text,
            )}
          >
            {state?.mark}
            {state !== null && (
              <span className={worded ? 'sr-only sm:not-sr-only' : 'sr-only'}>
                {' '}
                {state.word}
              </span>
            )}
          </span>
        </>
      )}
    </span>
  )
}

// Three dots for a chord, the ones to play filled: all of them, the lowest, or
// the rest.
export function ShapeDots({
  part,
  dim = false,
}: {
  part: ShapePart
  dim?: boolean
}) {
  const filled = [part !== 'lowest', part !== 'lowest', part !== 'upper']
  return (
    <svg
      viewBox="0 0 10 28"
      className={cx('h-7 w-2.5 flex-none', dim ? 'text-ink-muted' : 'text-ink')}
      aria-hidden
    >
      {filled.map((on, i) => (
        <circle
          key={i}
          cx={5}
          cy={4.5 + i * 9.5}
          r={on ? 4 : 2.75}
          fill={on ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth={on ? 0 : 1}
          opacity={on ? 1 : 0.5}
        />
      ))}
    </svg>
  )
}

const PARTS: Record<ShapePart, string> = {
  chord: 'whole chord',
  lowest: 'its lowest note',
  upper: 'the rest of it',
}

const FREE = '♪'

export function GridLegend({
  position: { bar, marks },
}: {
  position: Position
}) {
  const parts = new Set(
    marks.flatMap(({ rh }) => (typeof rh?.play === 'string' ? [rh.play] : [])),
  )
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-ink-soft">
      {parts.size > 1 &&
        [...parts].map((part) => (
          <span key={part} className="flex items-center gap-1.5">
            <ShapeDots part={part} /> {PARTS[part]}
          </span>
        ))}
      {bar.freeFrom !== undefined && (
        <span>
          {FREE} any note of the {bar.freeNotes ? 'key' : 'chord'}
        </span>
      )}
      {Object.values(STATE).map(({ mark, word, text }) => (
        <span key={word}>
          <b className={text}>{mark}</b> {word}
        </span>
      ))}
    </div>
  )
}
