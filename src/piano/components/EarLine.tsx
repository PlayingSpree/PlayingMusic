import { resolveAppPool } from '../store/practiceStore'
import type { EarOffer } from '../practice'
import { formatSpelling, type PitchClass } from '../theory'

// Past this many, the bass notes are counted rather than listed.
const LISTED_BASSES = 4

// What Ear would deal from a preset, or why it can't run (PIANO.md §6.7):
// Home's line under the mode chips and the session sheet's.
export function EarLine({
  presetId,
  diatonicKey,
}: {
  presetId: string
  diatonicKey: PitchClass
}) {
  const pool = resolveAppPool(presetId, diatonicKey)
  const { chords, basses, blocked } = pool.ear
  if (blocked !== null) return <>{BLOCKED_LINES[blocked](pool.preset.name)}</>
  const names = basses.map((pc) => formatSpelling(pool.rootSpelling(pc)))
  return (
    <>
      <b className="font-semibold text-ink-soft">{chords} passed chords</b> · on{' '}
      {names.length > LISTED_BASSES
        ? `${names.length} bass notes`
        : listed(names)}
    </>
  )
}

const BLOCKED_LINES: Record<
  NonNullable<EarOffer['blocked']>,
  (preset: string) => string
> = {
  'one-per-bass': (preset) =>
    `${preset} has one chord per bass note, so there is nothing to tell apart. Try Major + minor triads.`,
  'not-passed': () =>
    'Pass more chords first: Ear needs two on the same bass note.',
}

// "C, C♯ and D".
function listed(names: readonly string[]): string {
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}
