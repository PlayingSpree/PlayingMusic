import { cx } from '../../shared/ui/cx'
import {
  barMap,
  barNumber,
  type BarMark,
  type BarRange,
  type BarState,
  type WrittenBar,
} from '../practice/pieces'
import { barsClean, barsToCome, countOf } from './barWords'

// What the bars of a piece look like by now (PIANO.md §6.9). The shapes tell
// them apart without the colors: an ✕ on the brightest cells, since those are the
// ones to find, a filled cell, an empty one.

const SMALL: Record<BarState, string> = {
  slipped: 'bg-danger text-surface',
  clean: 'bg-primary/45',
  new: 'border-2 border-muted-border',
}

const LARGE: Record<BarState, string> = {
  slipped: 'border-danger bg-danger text-surface',
  clean: 'border-primary/50 bg-primary-tint text-primary-light',
  new: 'border-dashed border-muted-border text-ink-muted',
}

// On a row of the Pieces tab: one line for most pieces, a few for the longest.
export function SmallBarMap({
  bars,
  marks,
}: {
  bars: number
  marks: readonly BarMark[]
}) {
  const map = barMap(bars, marks)
  const more = barsToCome(map)
  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="img"
        aria-label={`Slipped on: ${countOf(map, 'slipped')}`}
        className="flex flex-wrap gap-[3px]"
      >
        {map.map(({ state }, bar) => (
          <span
            key={bar}
            data-bar={state}
            className={cx(
              'flex size-3.5 items-center justify-center rounded-[4px] text-[11px] leading-none font-extrabold',
              SMALL[state],
            )}
          >
            {state === 'slipped' && '✕'}
          </span>
        ))}
      </div>
      <span className="text-[15px] text-ink-muted">
        {barsClean(map)}
        {more !== null && ` · ${more}`}
      </span>
    </div>
  )
}

const SAYS: Record<BarState, (slips: number) => string> = {
  slipped: (slips) => `${slips} slip${slips === 1 ? '' : 's'}`,
  clean: () => 'clean',
  new: () => 'not played yet',
}

// The whole of it, with every bar's number. `next` is what the map suggests.
export function LargeBarMap({
  bars,
  marks,
  next,
}: {
  bars: readonly WrittenBar[]
  marks: readonly BarMark[]
  next: BarRange | null
}) {
  return (
    <ol aria-label="Every bar" className="flex flex-wrap gap-1.5">
      {barMap(bars.length, marks).map(({ state, slips }, bar) => {
        const suggested = next !== null && bar >= next.from && bar <= next.to
        return (
          <li
            key={bar}
            data-bar={state}
            aria-label={`Bar ${barNumber(bars, bar)}: ${SAYS[state](slips)}`}
            className={cx(
              'flex h-13 w-12 flex-col items-center justify-center rounded-xl border-2 leading-tight tabular-nums',
              LARGE[state],
              suggested && 'outline-3 outline-offset-1 outline-info',
            )}
          >
            <span className="text-[13px] font-semibold">
              {barNumber(bars, bar)}
            </span>
            <span className="text-[15px] font-extrabold">
              {state === 'slipped'
                ? `✕${slips}`
                : state === 'clean'
                  ? '✓'
                  : '·'}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
