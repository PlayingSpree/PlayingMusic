import { useMemo } from 'react'
import {
  appStorage,
  computeBestStreak,
  dailyCounts,
  computeStreak,
  lastDateKeys,
  localDateKey,
  meetsGoal,
  parseDateKey,
  PersistedComboStats,
  recordsForSide,
} from '../storage'
import {
  allComboRows,
  comboKey,
  comboKeyBucket,
  comboLabel,
  handLabel,
  habitsIn,
  habitWords,
  handStandings,
  heardLately,
  itemSide,
  rankMostImproved,
  rankWorstCombos,
  RIGHTS_TO_CLEAR,
  soundLabel,
  type HandStanding,
  type HeardSound,
  type Side,
} from '../practice'
import { voicingLibrary } from '../theory'
import { allDays, useApp } from '../../shared/appStore'
import type { PracticeDays } from '../../shared/days'
import { useLibrary } from '../store/libraryStore'
import { usePractice } from '../store/practiceStore'
import { noun, Noun } from './sides'
import { shortDate } from './shortDate'
import { WrongNotes } from './WrongNotes'
import { StatCard, TrendChart, type TrendDay } from './trends'
import { Card, RaisedButton, SectionLabel } from '../../shared/ui/ui'
import { cx } from '../../shared/ui/cx'

// The Progress view (PIANO.md §7.5, formerly History): persisted trends
// across all sessions — the header stat cards, accuracy and time-to-correct
// per day, the streak calendar, most-improved / needs-work chords, and the
// lifetime best combo streak. Reads the persisted records once per mount;
// practice is paused while it's open. It is the switched-to side's (§7.1),
// titled so the side is never a guess. The streak and the goal calendar are
// the whole app's; time and days count chords and scales together, and
// everything else, total prompts included, is the side's own.

const TREND_DAYS = 30
const CALENDAR_WEEKS = 12

function formatHours(minutes: number): string {
  return minutes >= 60
    ? `${(minutes / 60).toFixed(1)}h`
    : `${Math.round(minutes)} min`
}

export function ProgressView({
  onBack,
  onChordStats,
}: {
  onBack: () => void
  onChordStats: () => void
}) {
  const goalMinutes = useApp((s) => s.goalMinutes)
  const customRules = useLibrary((s) => s.customRules)
  const side = usePractice((s) => s.side)

  const data = useMemo(() => {
    const library = voicingLibrary(customRules)
    const { dailyRecords, comboStats, wrongNotes } = appStorage.state
    const sideRecords = recordsForSide(dailyRecords, side)
    const todayKey = localDateKey(new Date())
    const trendKeys = lastDateKeys(todayKey, TREND_DAYS)

    const accuracyDays: TrendDay[] = []
    const timeDays: TrendDay[] = []
    for (const key of trendKeys) {
      const record = sideRecords[key]
      const hasPrompts = record !== undefined && record.prompts > 0
      // Time-to-correct divides by the *timed* prompts: a day's Song bars are
      // prompts, but clock-paced ones with no span to average (§6.5). A day of
      // nothing but Song bars is therefore a gap in the time chart, not a zero.
      const hasTimes = record !== undefined && record.timedPrompts > 0
      accuracyDays.push({
        key,
        value: hasPrompts
          ? (100 * record.firstTrySuccesses) / record.prompts
          : null,
        detail: hasPrompts
          ? `${shortDate(key)} — ${Math.round((100 * record.firstTrySuccesses) / record.prompts)}% first-try (${record.prompts} prompts)`
          : `${shortDate(key)} — no prompts`,
      })
      timeDays.push({
        key,
        value: hasTimes
          ? record.timeToCorrectMs / record.timedPrompts / 1000
          : null,
        detail: hasTimes
          ? `${shortDate(key)} — ${(record.timeToCorrectMs / record.timedPrompts / 1000).toFixed(1)}s avg to correct`
          : `${shortDate(key)} — no timed prompts`,
      })
    }

    const allRows = allComboRows(comboStats, library)
    const rows = allRows.filter((row) => comboKeyBucket(row.key) === side)
    const combos = rows.map((row) => row.combo)
    // The two hands side by side (§7.5), once something was played for one, so
    // a page with nothing by hand doesn't show two empty cards.
    const standings = handStandings(rows)
    const stats = new PersistedComboStats(appStorage)
    const allRecords = Object.values(dailyRecords)
    // The goal, the streak and its calendar are the whole app's (DESIGN.md
    // §3); the rest of this page is the piano's.
    const days = allDays()
    return {
      accuracyDays,
      timeDays,
      calendarKeys: lastDateKeys(todayKey, CALENDAR_WEEKS * 7),
      days,
      streak: computeStreak(days, goalMinutes, todayKey),
      bestStreak: computeBestStreak(days, goalMinutes),
      bestComboStreak:
        side === 'scales'
          ? appStorage.state.bestScaleComboStreak
          : appStorage.state.bestComboStreak,
      totalMinutes: allRecords.reduce((sum, r) => sum + r.activeMinutes, 0),
      daysPracticed: allRecords.filter(
        (r) =>
          r.prompts > 0 ||
          r.activeMinutes > 0 ||
          dailyCounts(r, 'scales').prompts > 0 ||
          dailyCounts(r, 'ear').prompts > 0 ||
          dailyCounts(r, 'smooth').prompts > 0,
      ).length,
      totalPrompts: Object.values(sideRecords).reduce(
        (sum, r) => sum + r.prompts,
        0,
      ),
      improved: rankMostImproved(combos, stats).map((entry) => ({
        key: comboKey(entry.combo),
        label: comboLabel(entry.combo, undefined, library),
        metric: `▲ ${Math.round(entry.improvement * 100)} pts`,
      })),
      worst: rankWorstCombos(combos, stats).map(({ combo, record }) => ({
        key: comboKey(combo),
        label: comboLabel(combo, undefined, library),
        metric: `${Math.round((100 * record.firstTrySuccesses) / record.attempts)}% first-try`,
      })),
      hands: standings.some((s) => s.played > 0) ? standings : null,
      heard: side === 'chords' ? heardLately(allRows, library) : [],
      habits: habitsIn(wrongNotes)
        .filter(({ items }) => itemSide(items[0] ?? '') === side)
        .flatMap((habit) => habitWords(habit) ?? []),
      empty: allRecords.length === 0 && combos.length === 0,
    }
  }, [goalMinutes, customRules, side])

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
          <span className="text-2xl font-extrabold">
            {Noun(side, 1)} progress
          </span>
          <span className="flex-1" />
          <span className="flex items-center gap-2 whitespace-nowrap rounded-[14px] border-2 border-card-border bg-card px-3.5 py-1.5 text-sm font-extrabold">
            🔥 {data.streak}
          </span>
        </header>

        {data.empty ? (
          <Card className="p-10 text-center text-ink-muted">
            No practice history yet. Play a few prompts and this page fills up.
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard label="Best streak" value={`${data.bestStreak} days`} />
              <StatCard
                label="Time at the piano"
                value={formatHours(data.totalMinutes)}
              />
              <StatCard
                label="Days at the piano"
                value={String(data.daysPracticed)}
              />
              <StatCard
                label="Total prompts"
                value={String(data.totalPrompts)}
              />
            </div>

            {data.hands !== null && (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.hands.map((standing) => (
                  <HandCard
                    key={standing.hand}
                    side={side}
                    standing={standing}
                  />
                ))}
              </div>
            )}

            {data.heard.length > 0 && <ByEarCard heard={data.heard} />}

            {data.habits.length > 0 && (
              <Card
                className="flex flex-col gap-2 px-[18px] py-4"
                aria-label="What you play instead"
              >
                <div className="flex flex-col">
                  <b className="text-base">What you play instead</b>
                  <span className="text-xs text-ink-muted">
                    Gone once you play it right {RIGHTS_TO_CLEAR} times
                  </span>
                </div>
                <WrongNotes habits={data.habits} />
              </Card>
            )}

            <div className="grid gap-3 lg:grid-cols-2">
              <TrendChart
                title="First-try accuracy"
                hint="30 days"
                days={data.accuracyDays}
                domainMax={100}
                barClass="bg-primary"
              />
              <TrendChart
                title="Time to correct"
                hint="30 days · lower is better"
                days={data.timeDays}
                domainMax={null}
                barClass="bg-info"
              />
            </div>

            <div className="grid gap-3 lg:grid-cols-[auto_1fr_1fr]">
              <StreakCalendar
                days={data.calendarKeys}
                records={data.days}
                goalMinutes={goalMinutes}
              />
              <ComboList
                title="▲ Most improved"
                titleClass="text-primary-light"
                rows={data.improved}
                metricClass="text-primary-light"
              />
              <ComboList
                title="Needs work"
                titleClass="text-danger"
                rows={data.worst}
                metricClass="text-danger"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <RaisedButton
                variant="raised"
                size="sm"
                className="text-primary-light"
                onClick={onChordStats}
              >
                Every {noun(side, 1)}&rsquo;s stats →
              </RaisedButton>
              <span className="text-sm text-ink-muted">
                Best combo streak:{' '}
                <b className="text-ink">{data.bestComboStreak}</b> first-try in
                a row
              </span>
            </div>
          </>
        )}
      </div>
    </main>
  )
}

// What a hand has played, in the side's words. A chord counts once per voicing
// it was asked in, so for chords the figure names no unit.
const HAND_WORDS: Record<Side, { played: string; none: string }> = {
  chords: { played: 'played', none: 'Nothing played yet' },
  scales: { played: 'runs', none: 'No runs played yet' },
}

// One hand's chords or scale runs at a glance (§7.5): how many are at the pass
// bar out of how many played, and the recent first-try share. Two of these side by
// side are the point — the gap between hands is what the page is showing.
function HandCard({ side, standing }: { side: Side; standing: HandStanding }) {
  const { hand, played, passing, recentFirstTry } = standing
  return (
    <Card className="flex items-center gap-4 px-4 py-3">
      <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-extrabold text-slate-900">
        {handLabel(hand)}
      </span>
      {played === 0 ? (
        <span className="text-sm text-ink-muted">{HAND_WORDS[side].none}</span>
      ) : (
        <>
          <div>
            <SectionLabel className="text-xs">D or better</SectionLabel>
            <div className="text-[22px] font-extrabold">
              {passing}
              <span className="text-base text-ink-muted">
                {' '}
                / {played} {HAND_WORDS[side].played}
              </span>
            </div>
          </div>
          <div>
            <SectionLabel className="text-xs">Recent first-try</SectionLabel>
            <div className="text-[22px] font-extrabold">
              {recentFirstTry === null
                ? '—'
                : `${Math.round(recentFirstTry * 100)}%`}
            </div>
          </div>
        </>
      )}
    </Card>
  )
}

// The recent first-try share of each chord type by ear (§7.5). Ear's only place
// on this page: everything else on it is chords by name.
function ByEarCard({ heard }: { heard: readonly HeardSound[] }) {
  return (
    <Card
      className="flex flex-wrap items-center gap-x-7 gap-y-3 px-4 py-3"
      aria-label="By ear"
    >
      <div className="flex flex-col">
        <b className="text-base">By ear</b>
        <SectionLabel className="text-xs">Recent first-try</SectionLabel>
      </div>
      {heard.map(({ kind, firstTry, total }) => (
        <div key={soundLabel(kind)}>
          <div className="text-sm font-semibold text-ink-soft">
            {soundLabel(kind)}
          </div>
          <div className="text-[22px] font-extrabold">
            {Math.round((100 * firstTry) / total)}%
          </div>
        </div>
      ))}
    </Card>
  )
}

function StreakCalendar({
  days,
  records,
  goalMinutes,
}: {
  days: string[]
  records: PracticeDays
  goalMinutes: number
}) {
  const firstDay = days[0]
  const leadingPad = firstDay ? (parseDateKey(firstDay).getDay() + 6) % 7 : 0

  return (
    <Card
      className="flex flex-col gap-2.5 px-[18px] py-4"
      aria-label="Goal calendar"
    >
      <div className="flex flex-col">
        <b className="text-base">Goal calendar</b>
        <span className="text-xs text-ink-muted">
          {CALENDAR_WEEKS} weeks · {goalMinutes} min/day
        </span>
      </div>
      <div
        className="grid w-fit grid-flow-col gap-[3px]"
        style={{ gridTemplateRows: 'repeat(7, 0.6875rem)' }}
      >
        {Array.from({ length: leadingPad }, (_, i) => (
          <div key={`pad-${i}`} aria-hidden className="h-[11px] w-[11px]" />
        ))}
        {days.map((key) => {
          const record = records[key]
          const practiced = record !== undefined && record.activeMinutes > 0
          const met = meetsGoal(record, goalMinutes)
          const minutes = Math.round(record?.activeMinutes ?? 0)
          const label = `${shortDate(key)} — ${
            practiced ? `${minutes} min${met ? ' ✓ goal met' : ''}` : 'rest day'
          }`
          return (
            <div
              key={key}
              role="img"
              aria-label={label}
              title={label}
              className={cx(
                'flex h-[11px] w-[11px] items-center justify-center rounded-sm',
                met ? 'bg-primary' : practiced ? 'bg-primary-tint' : 'bg-track',
              )}
            >
              {met && (
                <span className="block h-1 w-1 rounded-full bg-primary-ink" />
              )}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function ComboList({
  title,
  titleClass,
  rows,
  metricClass,
}: {
  title: string
  titleClass: string
  rows: { key: string; label: string; metric: string }[]
  metricClass: string
}) {
  return (
    <Card className="px-[18px] py-4 text-[15px]" aria-label={title}>
      <b className={cx('text-base', titleClass)}>{title}</b>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-ink-muted">Nothing here yet.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1.5 font-semibold text-ink-soft">
          {rows.map((row) => (
            <li key={row.key} className="flex justify-between gap-2">
              <span>{row.label}</span>
              <span className={metricClass}>{row.metric}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
