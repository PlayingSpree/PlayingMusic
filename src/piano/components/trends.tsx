import { cx } from '../../shared/ui/cx'
import { Card, SectionLabel } from '../../shared/ui/ui'

// The pieces both Progress pages are made of (PIANO.md §7.5).

export interface TrendDay {
  key: string
  value: number | null // null = no prompts that day (a gap, not a zero)
  detail: string
}

export function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <Card className="px-4 py-3">
      <SectionLabel className="text-xs">{label}</SectionLabel>
      <div className="text-[26px] font-extrabold">{value}</div>
    </Card>
  )
}

// Single-series day columns (30 slots). Days without practice render as gaps,
// not zeros. Chart colors: primary green for accuracy, info blue for time —
// each reads clearly on the navy card (dataviz).
export function TrendChart({
  title,
  hint,
  days,
  domainMax,
  barClass,
}: {
  title: string
  hint: string
  days: TrendDay[]
  domainMax: number | null
  barClass: string
}) {
  const values = days.flatMap((d) => (d.value === null ? [] : [d.value]))
  const peak = values.length > 0 ? Math.max(...values) : 0
  const max = domainMax ?? Math.max(1, Math.ceil(peak))

  return (
    <Card className="px-[18px] py-4" aria-label={title}>
      <div className="flex items-baseline justify-between">
        <b className="text-base">{title}</b>
        <span className="text-xs text-ink-muted">{hint}</span>
      </div>
      {values.length === 0 ? (
        <p className="mt-2.5 border-b-2 border-track pb-2 text-sm text-ink-muted">
          Nothing recorded in this window yet.
        </p>
      ) : (
        <div className="mt-2.5 flex h-[76px] items-end gap-[2px] border-b-2 border-track">
          {days.map((day) =>
            day.value === null ? (
              <div
                key={day.key}
                className="max-w-[18px] flex-1"
                title={day.detail}
              />
            ) : (
              <div
                key={day.key}
                className={cx('max-w-[18px] flex-1 rounded-t', barClass)}
                style={{ height: `${Math.max(4, (100 * day.value) / max)}%` }}
                title={day.detail}
              />
            ),
          )}
        </div>
      )}
    </Card>
  )
}
