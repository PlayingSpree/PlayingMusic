import { resolveAppPool } from '../store/practiceStore'
import { SMOOTH_MIN_CHORDS } from '../practice'
import type { PitchClass } from '../theory'

// What Smooth would deal from a preset, or why it can't run (PIANO.md §6.10):
// Home's line under the mode chips and the session sheet's.
export function SmoothLine({
  presetId,
  diatonicKey,
}: {
  presetId: string
  diatonicKey: PitchClass
}) {
  const { preset, smooth } = resolveAppPool(presetId, diatonicKey)
  switch (smooth.blocked) {
    case 'not-passed':
      return (
        <>
          Pass more chords first: Smooth needs {SMOOTH_MIN_CHORDS} to move
          between.
        </>
      )
    case 'too-few':
      return (
        <>
          {preset.name} has fewer than {SMOOTH_MIN_CHORDS} chords that fit one
          hand. Try Major triads.
        </>
      )
    case null:
      return (
        <>
          <b className="font-semibold text-ink-soft">
            {smooth.combos.length} passed chords
          </b>{' '}
          · each in the inversion nearest to the last
        </>
      )
  }
}
