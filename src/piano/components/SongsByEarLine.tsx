import { usePractice } from '../store/practiceStore'
import { SONG_STEPS } from '../practice'
import { keyName } from '../theory'

// What songs by ear will play and what comes next (PIANO.md §6.7): Home's line
// under the mode chips and the session sheet's.
export function SongsByEarLine() {
  const { step, key } = usePractice((s) => s.songsByEar)
  const now = SONG_STEPS[step]
  if (now === undefined) return null
  // Songs from the steps before keep coming (§6.7), so both, from minor on.
  const withMinor = SONG_STEPS.slice(0, step + 1).some(
    ({ mode }) => mode === 'minor',
  )
  const next = SONG_STEPS[step + 1]
  return (
    <>
      <b className="font-semibold text-ink-soft">
        Songs in {keyName(key, 'major')}
        {withMinor && ' or minor'}
      </b>{' '}
      · {now.chords}
      {next !== undefined && ` · ${next.adds} next, once these go well`}
    </>
  )
}
