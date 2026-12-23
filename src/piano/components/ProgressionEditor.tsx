import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { RaisedButton, SectionLabel } from '../../shared/ui/ui'
import { cx } from '../../shared/ui/cx'
import { windowInUse } from '../../shared/windowInUse'
import {
  addChord,
  barsInKey,
  captureChord,
  guessKey,
  MIN_OWN_CHORDS,
  nameChord,
  newLibraryId,
  NO_CAPTURE,
  numeralName,
  OWN_PROGRESSION_PREFIX,
  progressionText,
  readProgression,
  removeLastChord,
  songChordsInKey,
  songChordLabel,
  type TextProblem,
} from '../practice'
import {
  ALL_PITCH_CLASSES,
  keyName,
  spellRoot,
  type Key,
  type OwnProgression,
} from '../theory'
import { libraryStore } from '../store/libraryStore'
import { midiStore } from '../store/midiStore'
import { settingsStore } from '../store/settingsStore'

const MAX_PROBLEMS_SHOWN = 3

const FIELD_CLASS =
  'w-full min-w-0 rounded-[14px] border-2 border-card-border bg-surface px-3.5 py-2.5 text-ink placeholder:text-ink-faint'

const keyId = ({ key, mode }: Key) => `${key}:${mode}`

const KEYS: readonly Key[] = (['major', 'minor'] as const).flatMap((mode) =>
  ALL_PITCH_CLASSES.map((key) => ({ key, mode })),
)

// Writing a progression of the player's own (PIANO.md §6.5, §7.2), in the
// session sheet's place: one line of chords, typed or played in, and under it
// what the app made of them.
export function ProgressionEditor({
  own,
  onClose,
}: {
  own: OwnProgression | null // null: a new one
  onClose: () => void
}) {
  const [text, setText] = useState(own === null ? '' : progressionText(own))
  // null follows the chords; picking one settles it.
  const [pickedKey, setPickedKey] = useState<Key | null>(
    own && { key: own.key, mode: own.mode },
  )
  const [name, setName] = useState(
    own === null || own.name === numeralName(own.bars) ? '' : own.name,
  )
  const [unheard, setUnheard] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const helpId = useId()
  const textRef = useRef<HTMLTextAreaElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)

  // The keyboard writes into the same text. Every window hears it, so only the
  // one in use listens (DESIGN.md §3).
  useEffect(() => {
    let capture = NO_CAPTURE
    return midiStore.subscribe((state, prev) => {
      if (state.heldNotes === prev.heldNotes || !windowInUse()) return
      const step = captureChord(capture, prev.heldNotes, state.heldNotes)
      capture = step.capture
      if (step.played === null) return
      const named = nameChord(step.played)
      setUnheard(named.ok ? null : named.message)
      if (named.ok) setText((current) => addChord(current, named.name))
    })
  }, [])

  // In a long one, what matters stays in sight: the first chord that can't be
  // read, else the newest.
  useEffect(() => {
    const area = textRef.current
    if (area && document.activeElement !== area) {
      area.scrollTop = area.scrollHeight
    }
    const row = rowRef.current
    if (row === null) return
    const wrong = row.querySelector<HTMLElement>('[data-unread]')
    row.scrollTop = wrong === null ? row.scrollHeight : wrong.offsetTop
  }, [text])

  const read = useMemo(() => readProgression(text), [text])
  const key = pickedKey ?? guessKey(read)
  const bars = barsInKey(read, key)
  const defaultName = numeralName(bars)
  const count = read.bars.flat().length
  const savable = read.problems.length === 0 && count >= MIN_OWN_CHORDS
  const chords = songChordsInKey({
    progression: { id: '', name: '', mode: key.mode, bars },
    key: key.key,
  })

  const edit = (next: string) => {
    setText(next)
    setUnheard(null)
  }

  const save = () => {
    const { saveProgression, customProgressions } = libraryStore.getState()
    const id =
      own?.id ??
      newLibraryId(
        OWN_PROGRESSION_PREFIX,
        new Set(customProgressions.map((p) => p.id)),
      )
    if (
      saveProgression({ id, name: name.trim() || defaultName, ...key, bars })
    ) {
      // Saved to be played, in the key it was written in.
      settingsStore.getState().update({ songProgression: id, songKey: key.key })
      onClose()
    }
  }

  let readable = 0
  return (
    <>
      <div className="flex items-center">
        <b className="text-[22px] font-extrabold">
          {own === null ? 'Your own progression' : 'Edit progression'}
        </b>
        <RaisedButton
          variant="outline"
          size="sm"
          className="ml-auto"
          aria-label="Back to the session"
          onClick={onClose}
        >
          ✕
        </RaisedButton>
      </div>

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
        {count > 0 && (
          <div
            ref={rowRef}
            className="relative grid max-h-44 grid-cols-4 gap-1.5 overflow-y-auto"
          >
            {read.bars.flat().map(({ text: word, chord }, i) => {
              const shown = chord === null ? null : chords[readable++]
              return (
                <span
                  key={i}
                  data-unread={shown == null || undefined}
                  className={cx(
                    'flex min-w-0 flex-col items-center rounded-xl border-2 px-1 py-1 leading-tight',
                    shown == null
                      ? 'border-warn bg-warn-tint text-warn'
                      : 'border-muted-border bg-surface text-ink-soft',
                  )}
                >
                  <b className="max-w-full truncate font-extrabold">
                    {shown == null
                      ? word
                      : songChordLabel(
                          shown.named?.root ?? spellRoot(shown.root),
                          shown.typeId,
                        )}
                  </b>
                  <span className="text-[12px] font-semibold text-ink-muted">
                    {shown == null ? '⚠' : shown.named?.numeral}
                  </span>
                </span>
              )
            })}
          </div>
        )}
        {read.problems.slice(0, MAX_PROBLEMS_SHOWN).map((problem, i) => (
          <Problem
            key={i}
            problem={problem}
            onFix={({ start, end, text: better }) =>
              edit(text.slice(0, start) + better + text.slice(end))
            }
          />
        ))}
        {read.problems.length > MAX_PROBLEMS_SHOWN && (
          <p className="text-[13px] text-warn">
            and {read.problems.length - MAX_PROBLEMS_SHOWN} more like it
          </p>
        )}
        {unheard !== null && (
          <p className="text-[14px] font-semibold text-warn">⚠ {unheard}</p>
        )}
        {bars.some((bar) => bar.length > 1) && (
          <p className="text-[13px] text-ink-muted">
            Song plays one chord to a bar, so chords that share one get a bar
            each.
          </p>
        )}
        {bars.flat().some((chord) => chord.bass !== undefined) && (
          <p className="text-[13px] text-ink-muted">
            Song leaves the bass out: a chord with a slash is played as the
            chord before it.
          </p>
        )}
      </div>

      <label className="flex items-center justify-between gap-3 text-[15px] font-semibold text-ink-soft">
        <span>
          Key
          {pickedKey === null && count > 0 && (
            <span className="ml-2 text-[13px] text-ink-muted">guessed</span>
          )}
        </span>
        <select
          value={keyId(key)}
          onChange={(e) =>
            setPickedKey(KEYS.find((k) => keyId(k) === e.target.value) ?? null)
          }
          aria-label="Key it is written in"
          className="rounded-[10px] border-2 border-muted-border bg-surface px-2.5 py-1.5 text-[15px] font-semibold text-ink"
        >
          {KEYS.map((k) => (
            <option key={keyId(k)} value={keyId(k)}>
              {keyName(k.key, k.mode)}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center justify-between gap-3 text-[15px] font-semibold text-ink-soft">
        Name
        <input
          type="text"
          value={name}
          maxLength={60}
          placeholder={defaultName || 'optional'}
          onChange={(e) => setName(e.target.value)}
          className={cx(FIELD_CLASS, 'max-w-60 rounded-[10px]! py-1.5!')}
        />
      </label>

      {deleting && own !== null ? (
        <div className="flex flex-col gap-3 rounded-[16px] border-2 border-danger/40 bg-danger-tint p-3">
          <p className="text-sm font-semibold">
            Delete {own.name}? The practice on its chords stays.
          </p>
          <div className="flex gap-2">
            <RaisedButton
              size="sm"
              className="flex-1 border-danger! text-danger!"
              onClick={() => {
                libraryStore.getState().deleteProgression(own.id)
                onClose()
              }}
            >
              Delete
            </RaisedButton>
            <RaisedButton
              size="sm"
              variant="outline"
              className="flex-1"
              onClick={() => setDeleting(false)}
            >
              Cancel
            </RaisedButton>
          </div>
        </div>
      ) : (
        <div className="flex gap-2.5">
          <RaisedButton
            variant="primary"
            className="flex-1"
            disabled={!savable}
            onClick={save}
          >
            Save
          </RaisedButton>
          {own !== null && (
            <RaisedButton variant="outline" onClick={() => setDeleting(true)}>
              Delete
            </RaisedButton>
          )}
        </div>
      )}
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
