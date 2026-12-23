import { usePractice } from '../store/practiceStore'
import { useSettings } from '../store/settingsStore'
import type { ChordNameSize, FindState } from '../practice'
import { formatSpelling, keyName } from '../theory'
import { cx } from '../../shared/ui/cx'

const NAME_SIZE: Record<ChordNameSize, string> = {
  sm: 'text-5xl sm:text-6xl',
  md: 'text-6xl sm:text-7xl',
  lg: 'text-7xl sm:text-8xl',
  xl: 'text-8xl sm:text-9xl',
}

// A song by ear (PIANO.md §6.7): the key, the chord being looked for with as
// much of its name as is known, and the song as chips that fill in as they are
// found. A chip lights while the song plays it.
export function FindCard() {
  const find = usePractice((s) => s.find)
  const size = useSettings((s) => s.settings.chordNameSize)
  if (find === null) return null
  const { song, at, phase, sounding } = find
  const complete = phase === 'complete'
  // The one sounding while its names are up; else the one looked for.
  const chord =
    song.chords[complete && typeof sounding === 'number' ? sounding : at]
  if (chord === undefined) return null
  const named = complete || phase === 'found' || find.shown
  const isFound = (index: number) =>
    index < at || complete || (index === at && phase === 'found')

  return (
    <section className="flex flex-col items-center gap-5 text-center">
      <p
        className={cx(
          'rounded-full border-2 px-4 py-1 text-lg font-bold transition-colors',
          sounding === 'home'
            ? 'border-info bg-info-tint text-info-light'
            : 'border-muted-border text-ink-soft',
        )}
      >
        {keyName(song.key, song.mode)}
      </p>
      <h2 className={cx('font-extrabold tracking-tight', NAME_SIZE[size])}>
        {named ? (
          chord.name
        ) : (
          <>
            {find.bassKnown && `${formatSpelling(chord.root)} `}
            <span className="text-ink-faint">?</span>
          </>
        )}
      </h2>

      <ol className="flex justify-center gap-2 text-xl sm:gap-3.5">
        {song.chords.map(({ name, numeral }, index) => {
          const found = isFound(index)
          const lit =
            sounding === null ? index === at && !complete : index === sounding
          return (
            <li
              key={index}
              aria-current={index === at && !complete}
              className={cx(
                'flex min-h-[74px] min-w-[76px] flex-col items-center justify-center rounded-2xl border-2 px-2 py-2 leading-tight sm:min-w-[104px] sm:px-3',
                lit
                  ? 'border-primary ring-4 ring-primary/20'
                  : found
                    ? 'border-primary-shadow'
                    : 'border-muted-border',
                found ? 'bg-primary-tint' : 'bg-card',
              )}
            >
              <span
                className={cx(
                  'font-extrabold',
                  found ? 'text-primary-light' : 'text-ink-muted',
                )}
              >
                {found ? numeral : '?'}
              </span>
              {found && (
                <span className="text-[0.7em] font-semibold text-ink-soft">
                  {name}
                </span>
              )}
            </li>
          )
        })}
      </ol>

      <FindPill find={find} />
    </section>
  )
}

function FindPill({ find }: { find: FindState }) {
  const stepOpened = usePractice((s) => s.stepOpened)
  const { text, tone } = pillOf(find, stepOpened)
  return (
    <div className="flex min-h-11 items-center justify-center" role="status">
      <span
        className={cx(
          'inline-flex items-center rounded-3xl px-[18px] py-1.5',
          tone === 'good'
            ? 'bg-primary-tint text-lg font-extrabold text-primary-light'
            : tone === 'bad'
              ? 'bg-danger-tint text-lg font-extrabold text-danger'
              : 'bg-track text-base font-semibold text-ink-soft',
        )}
      >
        {text}
      </span>
    </div>
  )
}

function pillOf(
  { phase, song, at, sounding, bassKnown, shown, note }: FindState,
  stepOpened: string | null,
): { text: string; tone: 'good' | 'bad' | 'plain' } {
  const chord = song.chords[at]
  const bass = chord === undefined ? '' : formatSpelling(chord.root)
  const plain = (text: string) => ({ text, tone: 'plain' as const })
  switch (phase) {
    case 'found':
      return { text: `✓ ${chord?.numeral}`, tone: 'good' }
    case 'complete':
      return {
        text:
          stepOpened === null
            ? '✓ The whole song. Play along if you like.'
            : `★ That opened a step: songs with ${stepOpened} come next`,
        tone: 'good',
      }
    case 'lifting':
      return plain('Lift your hands to hear what comes next')
    case 'listening':
      return plain(
        sounding === 'home'
          ? `👂 This is home: ${song.home.name}`
          : '👂 The whole song. Try keys while it plays, nothing is wrong yet.',
      )
    case 'finding':
    case 'missed':
      break
  }
  if (note?.kind === 'more') {
    return plain('◐ Those notes are all in it. One is missing.')
  }
  if (note?.kind === 'played') {
    const played =
      note.chord === null
        ? 'Not that one'
        : `You played ${note.chord.name} · ${note.chord.numeral}`
    const help = shown
      ? ' — answer shown on the keyboard'
      : bassKnown
        ? ` — the bass is ${bass}`
        : ''
    return { text: `✕ ${played}${help}`, tone: 'bad' }
  }
  if (shown) return plain('👂 The answer is on the keyboard. Play it to go on.')
  if (bassKnown) {
    return plain(`✓ ${bass} is the bass. Now the whole chord.`)
  }
  return plain('👂 Hunt for the bass with single keys, or play the chord')
}
