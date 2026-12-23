// Form fields of the preset maker and the voicing builder.

export const FIELD_CLASS =
  'w-full min-w-0 rounded-[14px] border-2 border-card-border bg-surface px-3.5 py-2.5 text-ink placeholder:text-ink-faint'

const ROW_CLASS =
  'flex items-center justify-between gap-3 text-[15px] font-semibold text-ink-soft'

const SMALL_FIELD_CLASS =
  'min-w-0 rounded-[10px] border-2 border-muted-border bg-surface px-2.5 py-1.5 text-[15px] font-semibold text-ink placeholder:text-ink-faint'

export function TextField({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string
  value: string
  placeholder?: string
  onChange: (value: string) => void
}) {
  return (
    <label className={ROW_CLASS}>
      {label}
      <input
        aria-label={label}
        type="text"
        value={value}
        maxLength={60}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`w-72 ${SMALL_FIELD_CLASS}`}
      />
    </label>
  )
}

// A number input whose empty state means "no constraint" — the voicing
// builder's span fields. The string state belongs to the caller so partial
// input ("1" on the way to "12") never snaps.
export function OptionalNumberField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className={ROW_CLASS}>
      {label}
      <input
        aria-label={label}
        type="number"
        min={0}
        value={value}
        placeholder="—"
        onChange={(e) => onChange(e.target.value)}
        className={`w-24 text-right ${SMALL_FIELD_CLASS}`}
      />
    </label>
  )
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <label className={ROW_CLASS}>
      {label}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className={SMALL_FIELD_CLASS}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}
