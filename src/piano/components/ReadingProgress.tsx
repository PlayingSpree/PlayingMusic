import { useMemo } from 'react'
import { localDateKey } from '../../shared/days'
import { Card, RaisedButton } from '../../shared/ui/ui'
import {
  addTallies,
  EMPTY_TALLY,
  hardSkills,
  notesShare,
  paceOf,
  rhythmShare,
  type ReadingTally,
} from '../practice/reading'
import { appStorage, lastDateKeys, pagesRead } from '../storage'
import { useReading } from '../store/readingStore'
import { HardToRead } from './HardToRead'
import { shortDate } from './shortDate'
import { StatCard, TrendChart, type TrendDay } from './trends'

const TREND_DAYS = 30

// Reading's Progress (PIANO.md §7.5): the picked level alone, since a page at 3
// and one at 8 have nothing to compare.
export function ReadingProgress({ onBack }: { onBack: () => void }) {
  const level = useReading((s) => s.level)
  const data = useMemo(() => {
    const { reading } = appStorage.state
    const keys = lastDateKeys(localDateKey(new Date()), TREND_DAYS)
    const tallies = keys.map((key) =>
      level === null ? undefined : reading.days[key]?.[level],
    )
    const trend = (
      figure: (tally: ReadingTally) => number | null,
      words: (value: number) => string,
    ): TrendDay[] =>
      keys.map((key, i) => {
        const tally = tallies[i]
        const value = tally === undefined ? null : figure(tally)
        return {
          key,
          value,
          detail: `${shortDate(key)} — ${value === null ? 'nothing to show' : words(value)}`,
        }
      })
    const percent = (share: number | null) =>
      share === null ? null : 100 * share
    const month = tallies.reduce<ReadingTally>(
      (sum, tally) => (tally === undefined ? sum : addTallies(sum, tally)),
      EMPTY_TALLY,
    )
    return {
      notes: trend(
        (t) => percent(notesShare(t)),
        (v) => `${Math.round(v)}% of notes right`,
      ),
      rhythm: trend(
        (t) => percent(rhythmShare(t)),
        (v) => `${Math.round(v)}% in rhythm`,
      ),
      pace: trend(paceOf, (v) => `${Math.round(v)} beats a minute`),
      hard: hardSkills(month.skills),
      pages: pagesRead(reading),
      pagesHere: month.pages,
      days: Object.keys(reading.days).length,
    }
  }, [level])

  return (
    <main className="min-h-screen bg-surface px-6 py-6 text-ink">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <header className="flex items-center gap-3.5">
          <RaisedButton
            variant="outline"
            size="sm"
            className="whitespace-nowrap"
            onClick={onBack}
          >
            ← Home
          </RaisedButton>
          <span className="text-2xl font-extrabold">Reading progress</span>
        </header>
        {data.pages === 0 ? (
          <Card className="p-10 text-center text-ink-muted">
            No pages read yet. Read a few and this page fills up.
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard label="Level" value={String(level ?? '—')} />
              <StatCard
                label="At it, 30 days"
                value={`${data.pagesHere} ${data.pagesHere === 1 ? 'page' : 'pages'}`}
              />
              <StatCard label="Pages read" value={String(data.pages)} />
              <StatCard label="Days reading" value={String(data.days)} />
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
              <TrendChart
                title="Notes right"
                hint={`30 days · level ${level ?? '—'}`}
                days={data.notes}
                domainMax={100}
                barClass="bg-primary"
              />
              <TrendChart
                title="In rhythm"
                hint={`30 days · level ${level ?? '—'}`}
                days={data.rhythm}
                domainMax={100}
                barClass="bg-primary"
              />
              <TrendChart
                title="Beats a minute"
                hint="at your own speed"
                days={data.pace}
                domainMax={null}
                barClass="bg-info"
              />
            </div>
            <Card className="flex flex-col gap-3 px-[18px] py-4">
              <div className="flex items-baseline justify-between">
                <b className="text-base">Hard to read</b>
                <span className="text-xs text-ink-muted">
                  30 days · level {level ?? '—'}
                </span>
              </div>
              {data.hard.length > 0 ? (
                <HardToRead skills={data.hard} />
              ) : (
                <p className="text-sm text-ink-muted">
                  Nothing stands out at this level.
                </p>
              )}
            </Card>
          </>
        )}
      </div>
    </main>
  )
}
