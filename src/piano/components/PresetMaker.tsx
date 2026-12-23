import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Card,
  Chip,
  RaisedButton,
  SectionLabel,
  Tabs,
} from '../../shared/ui/ui'
import { cx } from '../../shared/ui/cx'
import { windowInUse } from '../../shared/windowInUse'
import {
  chordListText,
  comboLabelParts,
  defaultPresetName,
  expandPreset,
  isScalePreset,
  moveListed,
  newLibraryId,
  poolChordKey,
  poolChords,
  presetSide,
  presetWarnings,
  progressForCopy,
  readChordList,
  removeListed,
  scaleTypeTitle,
  songChordLabel,
  unlockOrderOf,
  type ChordList,
  type ChordPool,
  type ChordPreset,
  type Preset,
  type ScalePreset,
} from '../practice'
import {
  ALL_PITCH_CLASSES,
  CHORD_TYPES,
  formatSpelling,
  getScaleType,
  keyDisplayName,
  pitchClass,
  SCALE_SHAPES,
  SCALE_TYPES,
  spellRoot,
  voicingLibrary,
  type ChordTypeId,
  type PitchClass,
  type ScaleShapeId,
  type ScaleTypeId,
  type VoicingRule,
} from '../theory'
import { libraryStore, useLibrary } from '../store/libraryStore'
import { midiStore } from '../store/midiStore'
import {
  allBuiltInPresets,
  practiceStore,
  resolveAppPool,
  usePractice,
} from '../store/practiceStore'
import { passedTakenOutBy } from '../store/presetProgress'
import { useSettings } from '../store/settingsStore'
import { ChordText } from './ChordText'
import { SelectField, TextField } from './fields'
import { PageHeader } from './PageHeader'
import { counted, noun } from './sides'
import { VoicingBuilder } from './VoicingBuilder'

const toggle = <T,>(list: readonly T[], item: T): T[] =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item]

// Making a preset of the player's own (PIANO.md §7.7): a new one of the side
// that is open, a copy of `from`, or `from` itself changed.
export function PresetMaker({
  from,
  copy,
  onSaved,
  onClose,
}: {
  from: Preset | null
  copy: boolean
  onSaved: () => void
  onClose: () => void
}) {
  const side = usePractice((s) => s.side)
  const customRules = useLibrary((s) => s.customRules)
  const unlockByFifths = useSettings((s) => s.settings.unlockByFifths)
  const library = voicingLibrary(customRules)
  const editing = from !== null && !copy

  const [id] = useState(() =>
    editing
      ? from.id
      : newLibraryId(
          'preset',
          new Set(
            [
              ...allBuiltInPresets(0),
              ...libraryStore.getState().customPresets,
            ].map((p) => p.id),
          ),
        ),
  )
  const [name, setName] = useState(() => {
    if (from === null) return ''
    if (copy) return `${from.name} copy`
    // One named by what is in it goes on being so.
    return from.name === defaultPresetName(from, library) ? '' : from.name
  })
  const [chords, setChords] = useState<Omit<ChordPreset, 'id' | 'name'>>(
    from !== null && !isScalePreset(from)
      ? { pool: from.pool, voicingIds: from.voicingIds }
      : { pool: { kind: 'explicit', chords: [] }, voicingIds: ['any'] },
  )
  const [scales, setScales] = useState<
    Omit<ScalePreset, 'id' | 'name' | 'kind'>
  >(
    from !== null && isScalePreset(from)
      ? { pool: from.pool, shapeIds: from.shapeIds }
      : {
          pool: { kind: 'product', roots: [], scaleTypes: ['major'] },
          shapeIds: ['up-1'],
        },
  )
  // A word in the list that isn't a chord yet.
  const [unread, setUnread] = useState(false)

  const makesScales = (from === null ? side : presetSide(from)) === 'scales'
  const unnamed: Preset = makesScales
    ? { kind: 'scale', id, name: '', ...scales }
    : { id, name: '', ...chords }
  const defaultName = defaultPresetName(unnamed, library)
  const draft: Preset = { ...unnamed, name: name.trim() || defaultName }
  const { combos } = expandPreset(draft, library)
  const order = unlockOrderOf(draft, combos, unlockByFifths)
  const problem = problemOf(draft, combos.length, unread)
  const warnings = isScalePreset(draft)
    ? blockWarning(draft)
    : presetWarnings(draft, library).map((warning) => warning.message)

  // Not while there is nothing to save.
  const takenOut =
    editing && order.length > 0 ? passedTakenOutBy(draft, library) : []

  const save = () => {
    const source =
      from !== null && copy
        ? resolveAppPool(from.id, practiceStore.getState().diatonicKey)
        : null
    if (!libraryStore.getState().savePreset(draft)) return
    if (!editing) {
      const store = practiceStore.getState()
      const record =
        source && progressForCopy(source, resolveAppPool(id, store.diatonicKey))
      if (record) store.saveProgress(record, id)
      store.setPreset(id)
    }
    onSaved()
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={
          editing
            ? `Edit ${from.name}`
            : from === null
              ? `Your own ${noun(side)}`
              : `From ${from.name}`
        }
        back="Cancel"
        onBack={onClose}
      />

      <Card className="flex flex-col gap-5 p-5 sm:p-6">
        {isScalePreset(draft) ? (
          <ScaleFields value={draft} onChange={setScales} />
        ) : (
          <ChordFields
            value={draft}
            order={order}
            onChange={(next) => setChords({ ...chords, ...next })}
            onUnread={setUnread}
          />
        )}

        <TextField
          label="Name"
          value={name}
          placeholder={defaultName || 'optional'}
          onChange={setName}
        />

        <div className="flex flex-col gap-1.5 text-[14px]">
          {takenOut.length > 0 && (
            <p className="font-semibold text-warn">
              ⚠ Takes out {takenOut.join(', ')}, which you have passed.
            </p>
          )}
          {warnings.map((message) => (
            <p key={message} className="font-semibold text-warn">
              ⚠ {message}
            </p>
          ))}
          <p className="text-ink-muted">
            {problem ??
              `${counted(side, order.length)}${combos.length > order.length ? `, ${combos.length} ways to play them` : ''}. ${orderLine(draft, order)}`}
          </p>
        </div>

        <RaisedButton
          variant="primary"
          size="lg"
          disabled={problem !== null}
          onClick={save}
        >
          {editing ? 'Save' : 'Save and pick'}
        </RaisedButton>
      </Card>
    </div>
  )
}

function problemOf(
  draft: Preset,
  comboCount: number,
  unread: boolean,
): string | null {
  const { pool } = draft
  if (unread) return 'One of the words above isn’t a chord yet.'
  if (pool.kind === 'explicit' && pool.chords.length === 0) {
    return 'Play or type the first chord.'
  }
  if (pool.kind === 'product') {
    if (pool.roots.length === 0) return 'Pick a root.'
    const types = 'scaleTypes' in pool ? pool.scaleTypes : pool.chordTypes
    if (types.length === 0) return 'Pick a type.'
  }
  if (isScalePreset(draft)) {
    if (draft.shapeIds.length === 0) return 'Pick a shape.'
  } else if (draft.voicingIds.length === 0) return 'Pick a voicing.'
  return comboCount === 0 ? 'None of these can be played this way.' : null
}

function blockWarning({ pool, shapeIds }: ScalePreset): string[] {
  return shapeIds.includes('block') &&
    pool.scaleTypes.some((id) => getScaleType(id).family === 'arpeggio')
    ? ['An arpeggio has no block, so those are left out']
    : []
}

const ORDER_SHOWN = 8

function orderLine(preset: Preset, order: readonly string[]): string {
  if (preset.pool.kind === 'explicit') return 'They open in this order.'
  const labels = new Map(
    isScalePreset(preset)
      ? expandPreset(preset).combos.map((combo) => [
          poolChordKey(combo),
          comboLabelParts(combo).name,
        ])
      : poolChords(preset.pool).map((chord) => [
          poolChordKey(chord),
          songChordLabel(spellRoot(chord.root), chord.typeId),
        ]),
  )
  const shown = order.slice(0, ORDER_SHOWN).map((key) => labels.get(key) ?? key)
  return `They open as ${shown.join(isScalePreset(preset) ? ', ' : ' ')}${order.length > ORDER_SHOWN ? ' …' : '.'}`
}

const SOURCES = [
  { id: 'explicit', label: 'By chord' },
  { id: 'product', label: 'By type' },
  { id: 'diatonic', label: 'By key' },
] as const satisfies readonly { id: ChordPool['kind']; label: string }[]

const KEY_OPTIONS = ALL_PITCH_CLASSES.map((pc) => ({
  value: String(pc),
  label: keyDisplayName(pc),
}))

function ChordFields({
  value: { pool, voicingIds },
  order,
  onChange,
  onUnread,
}: {
  value: ChordPreset
  order: readonly string[]
  onChange: (next: Partial<Pick<ChordPreset, 'pool' | 'voicingIds'>>) => void
  onUnread: (unread: boolean) => void
}) {
  // Each tab as it was left, for looking at another and coming back.
  const [text, setText] = useState(
    pool.kind === 'explicit' ? chordListText(pool.chords) : '',
  )
  const [written, setWritten] = useState('')
  const [left, setLeft] = useState<
    Partial<Record<ChordPool['kind'], ChordPool>>
  >({})

  const setList = (next: string) => {
    const list = readChordList(next)
    setText(next)
    onUnread(list.problems.length > 0)
    onChange({ pool: { kind: 'explicit', chords: list.chords } })
  }

  const show = (kind: ChordPool['kind']) => {
    if (kind === pool.kind) return
    setLeft({ ...left, [pool.kind]: pool })
    onUnread(false)
    if (kind === 'explicit') {
      // The other tabs' chords written out, in the order they open, unless the
      // player has written a list of their own.
      if (text.trim() !== '' && text !== written) return setList(text)
      const chords = poolChords(pool).toSorted(
        (a, b) =>
          order.indexOf(poolChordKey(a)) - order.indexOf(poolChordKey(b)),
      )
      const list = chordListText(chords)
      setWritten(list)
      return setList(list)
    }
    onChange({
      pool:
        left[kind] ??
        (kind === 'product'
          ? { kind, roots: ALL_PITCH_CLASSES, chordTypes: ['maj'] }
          : { kind, key: 0 }),
    })
  }

  return (
    <>
      <Tabs tabs={SOURCES} value={pool.kind} onChange={show} />
      {pool.kind === 'explicit' && <ListFields text={text} onEdit={setList} />}
      {pool.kind === 'product' && (
        <>
          <ChipGroup label="Types">
            {CHORD_TYPES.map((type) => (
              <Pick
                key={type.id}
                selected={pool.chordTypes.includes(type.id)}
                onClick={() =>
                  onChange({
                    pool: {
                      ...pool,
                      chordTypes: toggle<ChordTypeId>(pool.chordTypes, type.id),
                    },
                  })
                }
              >
                {type.name}
              </Pick>
            ))}
          </ChipGroup>
          <RootChips
            roots={pool.roots}
            onChange={(roots) => onChange({ pool: { ...pool, roots } })}
          />
        </>
      )}
      {pool.kind === 'diatonic' && (
        <SelectField
          label="Key"
          value={String(pool.key)}
          options={KEY_OPTIONS}
          onChange={(v) =>
            onChange({ pool: { ...pool, key: Number(v) as PitchClass } })
          }
        />
      )}
      <VoicingFields
        voicingIds={voicingIds}
        onChange={(ids) => onChange({ voicingIds: ids })}
      />
    </>
  )
}

function ListFields({
  text,
  onEdit,
}: {
  text: string
  onEdit: (text: string) => void
}) {
  const list = readChordList(text)
  const [tapped, setTapped] = useState<string | null>(null)
  const index = list.items.findIndex((item) => labelOf(item) === tapped)
  const last = list.items.length - 1

  return (
    <ChordText
      text={text}
      problems={list.problems}
      onEdit={onEdit}
      refuse={(name, current) =>
        readChordList(`${current} ${name}`).items.length ===
        readChordList(current).items.length
          ? `${name} is in the list already.`
          : null
      }
    >
      {list.items.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {list.items.map((item) => {
            const label = labelOf(item)
            return (
              <Chip
                key={label}
                selected={label === tapped}
                aria-pressed={label === tapped}
                onClick={() => setTapped(label === tapped ? null : label)}
                className={cx(
                  'px-3 py-1.5 text-sm',
                  item.chord === null && 'border-warn! text-warn!',
                )}
              >
                {item.chord === null && '⚠ '}
                {label}
              </Chip>
            )
          })}
        </div>
      )}
      {index >= 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink-soft">
          <RaisedButton
            size="sm"
            className="px-3!"
            disabled={index === 0}
            onClick={() => onEdit(moveListed(list, index, -1))}
          >
            ◀ Earlier
          </RaisedButton>
          <RaisedButton
            size="sm"
            className="px-3!"
            disabled={index === last}
            onClick={() => onEdit(moveListed(list, index, 1))}
          >
            Later ▶
          </RaisedButton>
          <RaisedButton
            size="sm"
            className="px-3!"
            aria-label={`Take out ${tapped}`}
            onClick={() => onEdit(removeListed(list, index))}
          >
            ✕ Out
          </RaisedButton>
        </div>
      ) : (
        last > 0 && (
          <p className="text-[13px] text-ink-muted">
            Tap a chord to move it or take it out.
          </p>
        )
      )}
      {list.slash && (
        <p className="text-[13px] text-ink-muted">
          The bass note after a slash is left out: inversions are a voicing.
        </p>
      )}
    </ChordText>
  )
}

const labelOf = ({ text, chord }: ChordList['items'][number]) =>
  chord === null ? text : songChordLabel(spellRoot(chord.root), chord.typeId)

function VoicingFields({
  voicingIds,
  onChange,
}: {
  voicingIds: readonly string[]
  onChange: (ids: readonly string[]) => void
}) {
  const customRules = useLibrary((s) => s.customRules)
  // null is a new one.
  const [building, setBuilding] = useState<VoicingRule | null | undefined>()

  if (building !== undefined) {
    return (
      <VoicingBuilder
        rule={building}
        onClose={() => setBuilding(undefined)}
        onDeleted={(id) => {
          const left = voicingIds.filter((v) => v !== id)
          onChange(left.length > 0 ? left : ['any'])
          setBuilding(undefined)
        }}
        onSaved={(id) => {
          if (building === null) {
            // The new one is what these are to be played in.
            onChange([...voicingIds.filter((v) => v !== 'any'), id])
          }
          setBuilding(undefined)
        }}
      />
    )
  }
  return (
    <ChipGroup label="Voicings">
      {voicingLibrary(customRules).rules.map((rule) => (
        <Pick
          key={rule.id}
          selected={voicingIds.includes(rule.id)}
          onClick={() => onChange(toggle(voicingIds, rule.id))}
        >
          {rule.name}
        </Pick>
      ))}
      <QuietButton onClick={() => setBuilding(null)}>+ New</QuietButton>
      {customRules.map((rule) => (
        <QuietButton key={rule.id} onClick={() => setBuilding(rule)}>
          ✎ {rule.name}
        </QuietButton>
      ))}
    </ChipGroup>
  )
}

function ScaleFields({
  value: { pool, shapeIds },
  onChange,
}: {
  value: ScalePreset
  onChange: (next: Pick<ScalePreset, 'pool' | 'shapeIds'>) => void
}) {
  const families = [
    { label: 'Scales', family: 'scale' },
    { label: 'Arpeggios', family: 'arpeggio' },
  ] as const
  return (
    <>
      <RootChips
        roots={pool.roots}
        onChange={(roots) => onChange({ pool: { ...pool, roots }, shapeIds })}
      />
      {families.map(({ label, family }) => (
        <ChipGroup key={family} label={label}>
          {SCALE_TYPES.filter((type) => type.family === family).map((type) => (
            <Pick
              key={type.id}
              selected={pool.scaleTypes.includes(type.id)}
              onClick={() =>
                onChange({
                  pool: {
                    ...pool,
                    scaleTypes: toggle<ScaleTypeId>(pool.scaleTypes, type.id),
                  },
                  shapeIds,
                })
              }
            >
              {scaleTypeTitle(type.id)}
            </Pick>
          ))}
        </ChipGroup>
      ))}
      <ChipGroup label="Shapes">
        {SCALE_SHAPES.map((shape) => (
          <Pick
            key={shape.id}
            selected={shapeIds.includes(shape.id)}
            onClick={() =>
              onChange({
                pool,
                shapeIds: toggle<ScaleShapeId>(shapeIds, shape.id),
              })
            }
          >
            {shape.name}
          </Pick>
        ))}
      </ChipGroup>
    </>
  )
}

// The roots to click, or to press on the keyboard: a key adds its root or drops
// it.
function RootChips({
  roots,
  onChange,
}: {
  roots: readonly PitchClass[]
  onChange: (roots: readonly PitchClass[]) => void
}) {
  // Ahead of `roots` while a render is on its way, for keys pressed together.
  const latest = useRef(roots)
  useEffect(() => {
    latest.current = roots
  }, [roots])
  useEffect(() =>
    midiStore.subscribe((state, prev) => {
      if (state.heldNotes === prev.heldNotes || !windowInUse()) return
      const pressed = [...state.heldNotes].filter(
        (note) => !prev.heldNotes.has(note),
      )
      if (pressed.length === 0) return
      latest.current = pressed
        .map(pitchClass)
        .reduce<readonly PitchClass[]>(toggle, latest.current)
      onChange(latest.current)
    }),
  )
  const all = roots.length === ALL_PITCH_CLASSES.length
  return (
    <ChipGroup label="Roots" hint="Click them, or press them on your keyboard.">
      {ALL_PITCH_CLASSES.map((pc) => (
        <Pick
          key={pc}
          selected={roots.includes(pc)}
          onClick={() => onChange(toggle(roots, pc))}
        >
          {formatSpelling(spellRoot(pc))}
        </Pick>
      ))}
      <QuietButton onClick={() => onChange(all ? [] : ALL_PITCH_CLASSES)}>
        {all ? 'None' : 'All 12'}
      </QuietButton>
    </ChipGroup>
  )
}

function ChipGroup({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5">
      <SectionLabel>{label}</SectionLabel>
      <div className="flex flex-wrap gap-1.5">{children}</div>
      {hint !== undefined && (
        <p className="text-[13px] text-ink-muted">{hint}</p>
      )}
    </div>
  )
}

function Pick({
  selected,
  onClick,
  children,
}: {
  selected: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Chip
      selected={selected}
      aria-pressed={selected}
      onClick={onClick}
      className="px-3 py-1.5 text-sm"
    >
      {selected && '✓ '}
      {children}
    </Chip>
  )
}

function QuietButton({
  onClick,
  children,
}: {
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border-2 border-transparent px-2 py-1.5 text-sm font-bold text-ink-soft underline underline-offset-4"
    >
      {children}
    </button>
  )
}
