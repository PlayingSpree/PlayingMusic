import { useSettings } from '../store/settingsStore'
import { loopsPerPhrase, nextSongKey, songInKey } from '../practice'
import { keyName } from '../theory'

// What Song will play (PIANO.md §7.1): Home's line under the mode chips, since a
// real progression has nothing to do with the preset named above it.
export function SongLine() {
  const settings = useSettings((s) => s.settings)
  const inKey = songInKey(settings)
  if (inKey === null) {
    return (
      <>
        <b className="font-semibold text-ink-soft">Random chords</b> from this
        preset, {settings.songChordCount} at a time
      </>
    )
  }
  const { progression, key } = inKey
  return (
    <>
      <b className="font-semibold text-ink-soft">
        {progression.name} in {keyName(key, progression.mode)}
      </b>
      {settings.songKeyMoves &&
        ` · on to ${keyName(nextSongKey(key), progression.mode)} after ${loopsPerPhrase(progression.bars.length)} times round`}
    </>
  )
}
