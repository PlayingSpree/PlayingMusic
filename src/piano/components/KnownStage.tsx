import { useEffect } from 'react'
import { cx } from '../../shared/ui/cx'
import { Chip, RaisedButton, SectionLabel } from '../../shared/ui/ui'
import type { Prompt, Side } from '../practice'
import {
  knownStore,
  useKnown,
  type KnownChord,
  type KnownSession,
} from '../store/knownStore'
import { HandTag } from './HandControls'
import { KeyboardView } from './KeyboardView'
import { counted, noun } from './sides'

// Show what I know (PIANO.md §5.5): one chord name after another, each with a
// bar that runs out, and the ones played in time gathering below. No staff, as
// it would give the answer. Then what was found, where any of it can be left
// out again.
export function KnownStage({
  onHome,
  onPractice,
}: {
  onHome: () => void
  onPractice: () => void
}) {
  const session = useKnown((s) => s.session)
  const go = useKnown((s) => s.go)
  const finish = useKnown((s) => s.finish)
  // The no-keyboard screen took this one's place (§6.1).
  useEffect(() => () => knownStore.getState().interrupt(), [])
  // Nor is a chord let go in a hidden tab, where nobody sees its name.
  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'hidden') {
        knownStore.getState().interrupt()
      }
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])
  if (session === null) return null
  if (session.phase === 'done') {
    return <Result session={session} onHome={onHome} onPractice={onPractice} />
  }
  const { side, phase, known } = session

  return (
    <main className="flex min-h-screen flex-col bg-surface text-ink">
      <header className="flex items-center gap-3.5 px-6 py-4">
        <span className="min-w-0 flex-1 font-semibold text-ink-soft">
          {session.presetName} · ★ Show what I know
        </span>
        <RaisedButton
          variant="outline"
          size="sm"
          onClick={phase === 'ready' ? onHome : finish}
        >
          End
        </RaisedButton>
      </header>

      <div className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-8">
        {phase === 'ready' ? (
          <button
            type="button"
            onClick={go}
            className="flex w-full max-w-2xl flex-col items-center gap-3 rounded-[20px] border-2 border-dashed border-muted-border px-8 py-14 text-center transition-colors hover:border-primary"
          >
            <span className="text-5xl font-extrabold tracking-tight sm:text-6xl">
              Show what you know
            </span>
            <span className="text-lg text-ink-muted">
              Play each {noun(side, 1)} as it comes up. The ones you don’t know
              move on by themselves. Tap here or play any note to start.
            </span>
          </button>
        ) : (
          <>
            <Asked session={session} />
            {/* Newest first in a fixed height, so the name above never moves. */}
            <div className="flex w-full max-w-3xl flex-col items-center gap-3">
              <SectionLabel>★ {counted(side, known.length)}</SectionLabel>
              <div className="flex h-[124px] flex-wrap content-start justify-center gap-2 overflow-hidden">
                {[...known].reverse().map((chord) => (
                  <Chip
                    key={chord.key}
                    selected
                    className="px-3 py-1.5 text-sm"
                  >
                    ✓ {chord.label}
                  </Chip>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      <footer className="px-4 pb-8">
        <KeyboardView />
      </footer>
    </main>
  )
}

function Asked({ session }: { session: KnownSession }) {
  const { prompt, phase, ask, timed, withinMs } = session
  if (prompt === null) return null
  const { hand } = prompt
  const how = howOf(prompt)
  return (
    <section className="flex w-full max-w-2xl flex-col items-center gap-4 text-center">
      <h2
        className={cx(
          'text-6xl font-extrabold tracking-tight sm:text-8xl',
          phase === 'right' && 'text-primary-light',
          phase === 'later' && 'text-ink-muted',
        )}
      >
        {prompt.displayName}
      </h2>
      <p className="flex min-h-7 items-center gap-3 text-xl text-ink-muted">
        {hand && <HandTag hand={hand} />}
        {how}
      </p>
      <div
        className="flex h-11 w-full max-w-xs items-center justify-center"
        role="status"
      >
        {phase === 'right' && (
          <span className="rounded-full bg-primary-tint px-[18px] py-1.5 text-lg font-extrabold text-primary-light">
            ✓ got it
          </span>
        )}
        {phase === 'later' && (
          <span className="rounded-full bg-track px-[18px] py-1.5 text-lg font-semibold text-ink-soft">
            ↷ later
          </span>
        )}
        {phase === 'asking' && (
          <span className="h-2 w-full overflow-hidden rounded-full bg-track">
            <span
              key={ask}
              className="block h-full origin-left rounded-full bg-info"
              style={
                timed
                  ? { animation: `run-out ${withinMs}ms linear forwards` }
                  : undefined
              }
            />
          </span>
        )}
      </div>
    </section>
  )
}

// How the chord or scale is to be played, where the preset says: its voicing,
// or its shape. Its hand is a tag of its own.
function howOf(prompt: Prompt): string {
  if (prompt.kind === 'chord') {
    return prompt.voicing.id === 'any' ? '' : prompt.voicing.name
  }
  return prompt.shape.id === 'up-1' ? 'up' : prompt.shape.name
}

function Result({
  session: { side, presetName, known, next, more },
  onHome,
  onPractice,
}: {
  session: KnownSession
  onHome: () => void
  onPractice: () => void
}) {
  const toggle = useKnown((s) => s.toggle)
  const toggleAll = useKnown((s) => s.toggleAll)
  const go = useKnown((s) => s.go)
  const kept = known.filter((chord) => !chord.dropped)

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface p-6 text-ink sm:p-8">
      <div className="flex w-full max-w-xl flex-col gap-5">
        <div className="flex flex-col gap-1">
          <SectionLabel>{presetName}</SectionLabel>
          <span className="text-3xl font-extrabold tracking-tight">
            {headline(side, kept, known)} <span className="text-info">✦</span>
          </span>
        </div>

        {known.length > 0 && (
          <div className="flex flex-col gap-2.5">
            <p className="text-[15px] text-ink-muted">
              Passed, so in play here and in Daily. Tap one to leave it out.
              {known.length > 1 && (
                <>
                  {' '}
                  <button
                    type="button"
                    className="font-bold text-ink-soft underline"
                    onClick={toggleAll}
                  >
                    {kept.length > 0 ? 'Leave them all out' : 'Take them back'}
                  </button>
                </>
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              {known.map((chord) => (
                <Chip
                  key={chord.key}
                  selected={!chord.dropped}
                  tone={chord.dropped ? 'locked' : 'default'}
                  aria-pressed={!chord.dropped}
                  className="px-3 py-1.5 text-sm"
                  onClick={() => toggle(chord.key)}
                >
                  {chord.dropped ? '✕' : '✓'} {chord.label}
                </Chip>
              ))}
            </div>
          </div>
        )}

        {next.length > 0 && (
          <div className="flex flex-col gap-2">
            <SectionLabel>To learn now</SectionLabel>
            <div className="flex flex-wrap gap-2">
              {next.map((label) => (
                <Chip key={label} tone="info" className="px-3 py-1.5 text-sm">
                  {label} · new
                </Chip>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <RaisedButton
            autoFocus
            variant="primary"
            size="lg"
            className="flex-1 whitespace-nowrap"
            onClick={onPractice}
          >
            Free practice ▶
          </RaisedButton>
          {more && (
            <RaisedButton size="lg" onClick={go}>
              ★ Show more
            </RaisedButton>
          )}
          <RaisedButton variant="outline" size="lg" onClick={onHome}>
            Home
          </RaisedButton>
        </div>
      </div>
    </main>
  )
}

function headline(
  side: Side,
  kept: readonly KnownChord[],
  known: readonly KnownChord[],
): string {
  if (known.length === 0) return 'Let’s learn these'
  return kept.length === 0
    ? 'Just as it was before'
    : `You know ${counted(side, kept.length)}`
}
