import { pitchClass } from '../theory'

// One chord on a keyboard, for Course: which keys, and which hand's. As wide as
// it is given, so it fits a phone. The letters say the hand, not the color.

const RANGE = [41, 76] as const // F2 to E5
const WHITE = new Set([0, 2, 4, 5, 7, 9, 11])
const isWhite = (midi: number) => WHITE.has(pitchClass(midi))

const KEY = 20
const HEIGHT = 84
const BLACK_HEIGHT = 52

export function ChordKeys({
  left,
  right,
  held = NONE,
  wrong = NONE,
  range: [low, high] = RANGE,
  label,
}: {
  left: readonly number[]
  right: readonly number[]
  held?: ReadonlySet<number>
  wrong?: ReadonlySet<number>
  range?: readonly [low: number, high: number] // both white keys
  label: string
}) {
  const keys = Array.from({ length: high - low + 1 }, (_, i) => low + i)
  const whites = keys.filter(isWhite)
  const xOf = (midi: number) => {
    const below = whites.filter((white) => white < midi).length
    return isWhite(midi) ? below * KEY : below * KEY - KEY * 0.3
  }
  const key = (midi: number) => {
    const white = isWhite(midi)
    const width = white ? KEY : KEY * 0.6
    const height = white ? HEIGHT : BLACK_HEIGHT
    const hand = left.includes(midi) ? 'L' : right.includes(midi) ? 'R' : null
    const isWrong = wrong.has(midi)
    const isHeld = held.has(midi)
    const mark = isWrong ? '✕' : hand && isHeld ? '✓' : (hand ?? '')
    const fill = isWrong
      ? 'fill-danger'
      : hand && isHeld
        ? 'fill-primary'
        : hand === 'L'
          ? 'fill-info'
          : hand === 'R'
            ? 'fill-primary-light'
            : isHeld
              ? 'fill-ink-soft'
              : white
                ? 'fill-[#eceaf6]'
                : 'fill-track'
    return (
      <g key={midi}>
        <rect
          x={xOf(midi)}
          width={width}
          height={height}
          rx={2.5}
          className={`${fill} stroke-keybed`}
          strokeWidth={1.5}
        />
        {mark !== '' && (
          <text
            x={xOf(midi) + width / 2}
            y={height - 7}
            textAnchor="middle"
            className="fill-slate-900 text-[12px] font-extrabold"
          >
            {mark}
          </text>
        )}
      </g>
    )
  }
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`-1 -1 ${whites.length * KEY + 2} ${HEIGHT + 2}`}
      className="w-full max-w-[560px] rounded-lg border-2 border-card-border bg-keybed"
    >
      {whites.map(key)}
      {keys.filter((midi) => !isWhite(midi)).map(key)}
    </svg>
  )
}

const NONE: ReadonlySet<number> = new Set()
