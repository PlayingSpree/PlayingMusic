import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { RaisedButton, SectionLabel } from '../../shared/ui/ui'
import { cx } from '../../shared/ui/cx'
import { windowInUse } from '../../shared/windowInUse'
import {
  addChord,
  captureChord,
  nameChord,
  NO_CAPTURE,
  removeLastChord,
  type TextProblem,
} from '../practice'
import { midiStore } from '../store/midiStore'
import { FIELD_CLASS } from './fields'

const MAX_PROBLEMS_SHOWN = 3

// Chords as one line of text, typed as on a song sheet or played on the keyboard
// (PIANO.md §6.5, §7.7). `children` is what the app made of them, shown between
// the text and what is wrong with it.
export function ChordText({
  text,
  problems,
  onEdit,
  refuse,
  children,
}: {
  text: string
  problems: readonly TextProblem[]
  onEdit: (text: string) => void
  // Why a chord played isn't added, if it isn't.
  refuse?: (name: string, text: string) => string | null
  children?: ReactNode
}) {
  const [unheard, setUnheard] = useState<string | null>(null)
  const helpId = useId()
  const textRef = useRef<HTMLTextAreaElement>(null)
  const capture = useRef(NO_CAPTURE)
  // Ahead of `text` while a render is on its way, for a chord right behind
  // another.
  const latest = useRef(text)
  useEffect(() => {
    latest.current = text
  }, [text])

  const edit = (next: string) => {
    latest.current = next
    setUnheard(null)
    onEdit(next)
  }

  // The keyboard writes into the same text. Every window hears it, so only the
  // one in use listens (DESIGN.md §3).
  useEffect(() =>
    midiStore.subscribe((state, prev) => {
      if (state.heldNotes === prev.heldNotes || !windowInUse()) return
      const step = captureChord(
        capture.current,
        prev.heldNotes,
        state.heldNotes,
      )
      capture.current = step.capture
      if (step.played === null) return
      const named = nameChord(step.played)
      const problem = named.ok
        ? (refuse?.(named.name, latest.current) ?? null)
        : named.message
      if (named.ok && problem === null) {
        edit(addChord(latest.current, named.name))
      } else setUnheard(problem)
    }),
  )

  useEffect(() => {
    const area = textRef.current
    if (area && document.activeElement !== area) {
      area.scrollTop = area.scrollHeight
    }
  }, [text])

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <SectionLabel>Chords</SectionLabel>
        <textarea
          ref={textRef}
          autoFocus
          rows={3}
          value={text}
          placeholder="Am F C G"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label="Chords"
          aria-describedby={helpId}
          onChange={(e) => edit(e.target.value)}
          className={cx(FIELD_CLASS, 'resize-none text-lg font-semibold')}
        />
        <div className="flex items-start gap-3">
          <p id={helpId} className="flex-1 text-[13px] text-ink-muted">
            Type them as on a song sheet, or play them: each chord is added as
            you let go.
          </p>
          <RaisedButton
            variant="outline"
            size="sm"
            className="px-3! py-1.5!"
            aria-label="Take off the last chord"
            disabled={text.trim() === ''}
            onClick={() => edit(removeLastChord(text))}
          >
            ⌫ Last
          </RaisedButton>
        </div>
      </div>

      <div className="flex flex-col gap-2" aria-live="polite">
        {children}
        {problems.slice(0, MAX_PROBLEMS_SHOWN).map((problem, i) => (
          <Problem
            key={i}
            problem={problem}
            onFix={({ start, end, text: better }) =>
              edit(text.slice(0, start) + better + text.slice(end))
            }
          />
        ))}
        {problems.length > MAX_PROBLEMS_SHOWN && (
          <p className="text-[13px] text-warn">
            and {problems.length - MAX_PROBLEMS_SHOWN} more like it
          </p>
        )}
        {unheard !== null && (
          <p className="text-[14px] font-semibold text-warn">⚠ {unheard}</p>
        )}
      </div>
    </>
  )
}

// What is wrong, naming the word, with a close chord to take instead.
function Problem({
  problem: { message, fix },
  onFix,
}: {
  problem: TextProblem
  onFix: (fix: NonNullable<TextProblem['fix']>) => void
}) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-warn">
      <span>⚠ {message}</span>
      {fix !== undefined && (
        <button
          type="button"
          onClick={() => onFix(fix)}
          className="rounded-lg border-2 border-warn px-2 py-0.5 font-extrabold"
        >
          Use {fix.text}
        </button>
      )}
    </p>
  )
}
