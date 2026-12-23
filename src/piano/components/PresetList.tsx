import { useEffect, useMemo, useRef } from 'react'
import { SectionLabel } from '../../shared/ui/ui'
import { cx } from '../../shared/ui/cx'
import {
  PRESET_GUIDE,
  presetAbout,
  type PoolProgress,
  type Preset,
} from '../practice'
import { keyDisplayName, voicingLibrary, type PitchClass } from '../theory'
import { useLibrary } from '../store/libraryStore'
import { resolveAppPool, usePractice } from '../store/practiceStore'
import { counted } from './sides'

// The side's presets, by what they teach, each with how far the player is in it
// (PIANO.md §7.7). The Presets page and the session sheet both pick from it.
export function PresetList({
  selected,
  diatonicKey,
  onPick,
  onOpen,
  shown,
  wide = false,
}: {
  selected: string
  diatonicKey: PitchClass
  onPick: (id: string) => void
  // Looks inside without picking; the sheet has no place for that.
  onOpen?: (id: string) => void
  // The one to scroll to, coming back from its page.
  shown?: string
  wide?: boolean
}) {
  const side = usePractice((s) => s.side)
  const presets = usePractice((s) => s.presets)
  const progress = usePractice((s) => s.progress)
  const customRules = useLibrary((s) => s.customRules)

  const groups = useMemo(() => {
    const library = voicingLibrary(customRules)
    const row = (preset: Preset) => {
      const pool = resolveAppPool(preset.id, diatonicKey)
      return {
        preset,
        // Another preset's pool stands in for one that can't be played.
        playable: pool.presetId === preset.id,
        about:
          presetAbout(preset, library) +
          // The key the built-in one is set to; one of the player's own has its
          // key in the line already.
          (preset.id === 'diatonic'
            ? `. Now ${keyDisplayName(diatonicKey)}`
            : ''),
        progress: pool.progress,
      }
    }
    const byId = new Map(presets.map((preset) => [preset.id, preset]))
    const built = PRESET_GUIDE[side].map(({ title, presets: ids }) => ({
      title,
      rows: ids.flatMap(({ id }) => {
        const preset = byId.get(id)
        byId.delete(id)
        return preset === undefined ? [] : [row(preset)]
      }),
    }))
    return [{ title: 'Yours', rows: [...byId.values()].map(row) }, ...built]
    // The pools are resolved fresh, so re-run when the active one moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side, presets, diatonicKey, progress, customRules])

  const shownRef = useRef<HTMLLIElement>(null)
  useEffect(() => {
    shownRef.current?.scrollIntoView({ block: 'center' })
  }, [])

  return (
    <div className="flex flex-col gap-5">
      {groups
        .filter(({ rows }) => rows.length > 0)
        .map(({ title, rows }) => (
          <section key={title} className="flex flex-col gap-2">
            <SectionLabel>{title}</SectionLabel>
            <ul className={cx('grid gap-2', wide && 'lg:grid-cols-2')}>
              {rows.map(
                ({
                  preset: { id, name },
                  playable,
                  about,
                  progress: standing,
                }) => (
                  <li
                    key={id}
                    ref={id === shown ? shownRef : undefined}
                    className={cx(
                      'flex min-w-0 items-stretch overflow-hidden rounded-[16px] border-2',
                      id === selected
                        ? 'border-primary bg-primary-tint'
                        : 'border-card-border bg-card',
                    )}
                  >
                    <button
                      type="button"
                      aria-current={id === selected || undefined}
                      disabled={!playable && onOpen === undefined}
                      onClick={() => (playable ? onPick(id) : onOpen?.(id))}
                      className="flex min-w-0 flex-1 flex-col gap-1 px-4 py-2.5 text-left"
                    >
                      <span className="font-extrabold leading-tight text-ink">
                        {id === selected && '✓ '}
                        {name}
                      </span>
                      {about !== name && (
                        <span className="text-[13px] leading-tight text-ink-soft">
                          {about}
                        </span>
                      )}
                      <span className="mt-auto flex items-center gap-2.5 text-[13px] font-semibold text-ink-soft">
                        {playable && standing.passed > 0 && (
                          <StandingBar progress={standing} />
                        )}
                        {!playable
                          ? `⚠ can’t be played this way`
                          : standing.passed === 0
                            ? counted(side, standing.total)
                            : standing.passed === standing.total
                              ? `✓ all ${standing.total} passed`
                              : `${standing.passed} of ${standing.total} passed`}
                      </span>
                    </button>
                    {onOpen !== undefined && (
                      <button
                        type="button"
                        aria-label={`Look inside ${name}`}
                        onClick={() => onOpen(id)}
                        className="w-12 flex-none border-l-2 border-card-border text-lg font-bold text-ink-soft hover:text-ink"
                      >
                        →
                      </button>
                    )}
                  </li>
                ),
              )}
            </ul>
          </section>
        ))}
    </div>
  )
}

// Passed in green, with what is open on top of it in blue.
export function StandingBar({
  progress: { passed, unlocked, total },
  className = 'w-24',
}: {
  progress: PoolProgress
  className?: string
}) {
  const share = (count: number) => `${(100 * count) / Math.max(1, total)}%`
  return (
    <span
      aria-hidden
      className={cx(
        'flex h-2 flex-none overflow-hidden rounded-full bg-track',
        className,
      )}
    >
      <span className="bg-primary" style={{ width: share(passed) }} />
      <span
        className="bg-info-border"
        style={{ width: share(unlocked - passed) }}
      />
    </span>
  )
}
