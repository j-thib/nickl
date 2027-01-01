import { Fragment, useMemo, useState } from 'react'
import MonthBar from '../../components/MonthBar'
import SectionHead from '../../components/SectionHead'
import ExpenseRow, { ExpenseList } from './ExpenseRow'
import { UNCATEGORIZED_COLOR, withAlpha } from '../../lib/categories'
import {
  dateInMonth,
  dayOfMonth,
  daysInMonth,
  firstWeekdayOfMonth,
  formatWeekday,
  monthAbbr,
  monthKey,
  monthLabel,
  shiftMonth,
  todayISO,
} from '../../lib/dates'
import { formatUSD, formatUSDShort } from '../../lib/money'
import type { CategoryMap, ExpenseWithSplits } from './types'

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const TREND_MONTHS = 6

type Props = {
  expenses: ExpenseWithSplits[]
  categoryMap: CategoryMap
  nameById: Record<string, string>
  memberCount: number
  currentUserId: string | undefined
  month: string
  setMonth: (month: string) => void
  months: string[]
  onOpen: (expense: ExpenseWithSplits) => void
}

export default function CalendarTab({
  expenses,
  categoryMap,
  nameById,
  memberCount,
  currentUserId,
  month,
  setMonth,
  months,
  onOpen,
}: Props) {
  // Tracked with its month so switching months clears the selection without
  // an effect round-trip.
  const [selection, setSelection] = useState<{
    month: string
    day: number
  } | null>(null)
  const selectedDay = selection?.month === month ? selection.day : null
  const setSelectedDay = (day: number | null) =>
    setSelection(day === null ? null : { month, day })

  const totalsByMonth = useMemo(() => {
    const out: Record<string, number> = {}
    for (const e of expenses) {
      const key = monthKey(e.spent_at)
      out[key] = (out[key] ?? 0) + Number(e.amount)
    }
    return out
  }, [expenses])

  const inMonth = useMemo(
    () => expenses.filter((e) => monthKey(e.spent_at) === month),
    [expenses, month],
  )

  // What each person is liable for this month: the sum of their split shares,
  // which is unrelated to what they actually paid out of pocket.
  const perPerson = useMemo(() => {
    const totals: Record<string, number> = {}
    // Seeded in group order so the line reads the same from month to month,
    // and members with nothing owed this month still show up at $0.00.
    for (const uid of Object.keys(nameById)) totals[uid] = 0
    for (const e of inMonth) {
      for (const s of e.splits) {
        totals[s.user_id] = (totals[s.user_id] ?? 0) + Number(s.share_amount)
      }
    }
    return Object.entries(totals)
      // Someone since removed from the group only appears if they still carry
      // a share, so the parts keep adding up to the month's total.
      .filter(([uid, amount]) => uid in nameById || amount !== 0)
      .map(([uid, amount]) => ({
        uid,
        name: nameById[uid] ?? 'Unknown',
        amount,
      }))
  }, [inMonth, nameById])

  const byDay = useMemo(() => {
    const out: Record<number, ExpenseWithSplits[]> = {}
    for (const e of inMonth) {
      const day = dayOfMonth(e.spent_at)
      ;(out[day] ??= []).push(e)
    }
    return out
  }, [inMonth])

  const total = totalsByMonth[month] ?? 0
  const previousKey = shiftMonth(month, -1)
  const previousTotal = totalsByMonth[previousKey] ?? 0
  const delta =
    previousTotal > 0 ? ((total - previousTotal) / previousTotal) * 100 : null

  const dayTotals = Object.fromEntries(
    Object.entries(byDay).map(([day, items]) => [
      day,
      items.reduce((s, e) => s + Number(e.amount), 0),
    ]),
  ) as Record<number, number>
  const heaviestDay = Math.max(1, ...Object.values(dayTotals))

  const leading = firstWeekdayOfMonth(month)
  const dayCount = daysInMonth(month)
  const cells: (number | null)[] = [
    ...Array<null>(leading).fill(null),
    ...Array.from({ length: dayCount }, (_, i) => i + 1),
  ]

  const trend = useMemo(() => {
    const keys: string[] = []
    let cursor = month
    for (let i = 0; i < TREND_MONTHS; i++) {
      keys.unshift(cursor)
      cursor = shiftMonth(cursor, -1)
    }
    return keys.map((key) => ({ key, total: totalsByMonth[key] ?? 0 }))
  }, [month, totalsByMonth])
  const trendMax = Math.max(1, ...trend.map((t) => t.total))

  const selectedItems = selectedDay ? (byDay[selectedDay] ?? []) : []

  const today = todayISO()
  const todayDay = monthKey(today) === month ? dayOfMonth(today) : null

  return (
    <>
      <MonthBar month={month} setMonth={setMonth} months={months} />

      <div className="lg:mt-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
        <div className="min-w-0">
          <div className="flex flex-col items-center pt-4 pb-5 lg:pt-0">
            <span className="eyebrow">{monthLabel(month)}</span>
            <span className="font-mono tabular text-[36px] font-semibold leading-tight tracking-tight text-ink">
              {formatUSD(total)}
            </span>
            {delta !== null && (
              <span
                className={`mt-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11.5px] font-semibold ${
                  delta > 0
                    ? 'bg-accent/10 text-accent-dark'
                    : 'bg-brand/10 text-brand'
                }`}
              >
                {delta > 0 ? '▲' : '▼'} {Math.abs(delta).toFixed(0)}% vs{' '}
                {monthAbbr(previousKey)}
              </span>
            )}
            {total > 0 && perPerson.length > 0 && (
              <span className="mt-2 flex flex-wrap items-baseline justify-center gap-x-1.5 gap-y-0.5 text-[12px] text-muted">
                {perPerson.map((p, i) => (
                  <Fragment key={p.uid}>
                    {i > 0 && (
                      <span aria-hidden="true" className="text-muted/45">
                        ·
                      </span>
                    )}
                    <span className="whitespace-nowrap">
                      {p.name}:{' '}
                      <span className="font-mono tabular font-semibold text-ink/75">
                        {formatUSD(p.amount)}
                      </span>
                    </span>
                  </Fragment>
                ))}
              </span>
            )}
          </div>

          <div className="card rounded-3xl px-3 pt-3.5 pb-3 sm:p-4">
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5 mb-1.5">
              {DOW.map((d, i) => (
                <span
                  key={i}
                  className="text-center text-[10px] font-semibold text-muted"
                >
                  {d}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {cells.map((day, i) => {
                if (day === null)
                  return <span key={`pad-${i}`} className="aspect-square" />

                const items = byDay[day] ?? []
                const sum = dayTotals[day] ?? 0
                const active = selectedDay === day
                const isToday = todayDay === day
                const heaviest = items.length
                  ? items.reduce((a, b) =>
                      Number(b.amount) > Number(a.amount) ? b : a,
                    )
                  : null
                const tint = heaviest?.category_id
                  ? (categoryMap[heaviest.category_id]?.color ??
                    UNCATEGORIZED_COLOR)
                  : UNCATEGORIZED_COLOR
                // Square-root so a single huge outlier doesn't flatten the rest.
                const intensity =
                  sum > 0 ? 0.12 + 0.55 * Math.sqrt(sum / heaviestDay) : 0

                return (
                  <button
                    key={day}
                    type="button"
                    disabled={sum === 0}
                    onClick={() => setSelectedDay(active ? null : day)}
                    aria-pressed={active}
                    aria-current={isToday ? 'date' : undefined}
                    aria-label={`${monthAbbr(month)} ${day}${
                      sum > 0 ? `, ${formatUSD(sum)}` : ', no expenses'
                    }`}
                    style={
                      sum > 0 && !active
                        ? { background: withAlpha(tint, intensity) }
                        : undefined
                    }
                    className={`aspect-square min-w-0 rounded-[10px] sm:rounded-xl border flex flex-col items-center justify-center gap-px sm:gap-0.5 text-xs sm:text-[13px] transition ${
                      isToday && !active
                        ? 'border-ink/55'
                        : 'border-transparent'
                    } ${
                      active
                        ? 'bg-ink text-card shadow-raised'
                        : sum > 0
                          ? 'text-ink font-semibold hover:border-black/25'
                          : 'text-muted'
                    }`}
                  >
                    <span className="leading-none">{day}</span>
                    {sum > 0 && (
                      <span className="font-mono text-[8px] sm:text-[10px] font-semibold leading-none opacity-75">
                        {formatUSDShort(sum)}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <div className="min-w-0">
          {/* On phones a selected day takes the trend's place; on desktop
              there's room for both. */}
          <section className={selectedDay ? 'hidden lg:block' : undefined}>
            <SectionHead
              label={`Last ${TREND_MONTHS} months`}
              className="pt-6 lg:pt-1"
            />
            <div className="card rounded-3xl flex items-end gap-1.5 sm:gap-2.5 px-3 sm:px-4 py-4">
              {trend.map((t) => {
                const active = t.key === month
                const selectable = months.includes(t.key)
                return (
                  <button
                    key={t.key}
                    type="button"
                    disabled={!selectable}
                    onClick={() => setMonth(t.key)}
                    aria-label={`${monthLabel(t.key)}, ${formatUSD(t.total)}`}
                    aria-pressed={active}
                    className="group flex-1 flex flex-col items-center gap-1.5 rounded-lg disabled:opacity-45"
                  >
                    <span
                      className={`font-mono text-[9px] sm:text-[11px] font-semibold ${
                        active ? 'text-ink' : 'text-muted'
                      }`}
                    >
                      {t.total > 0 ? formatUSDShort(t.total) : '—'}
                    </span>
                    <span className="w-full h-[74px] lg:h-[120px] rounded-lg bg-black/[.045] flex items-end overflow-hidden">
                      <span
                        className={`w-full rounded-lg transition-all duration-300 ${
                          active
                            ? 'bg-brand'
                            : 'bg-brand/35 group-hover:bg-brand/55'
                        }`}
                        style={{ height: `${(t.total / trendMax) * 100}%` }}
                      />
                    </span>
                    <span
                      className={`text-[10px] sm:text-[11.5px] ${
                        active ? 'text-ink font-semibold' : 'text-muted'
                      }`}
                    >
                      {monthAbbr(t.key)}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          {selectedDay ? (
            <section className="animate-rise-in">
              <SectionHead
                label={`${formatWeekday(dateInMonth(month, selectedDay))}, ${monthAbbr(month)} ${selectedDay}`}
                trailing={
                  <button
                    type="button"
                    onClick={() => setSelectedDay(null)}
                    className="-my-2 px-2 py-2 text-[12px] font-semibold text-brand hover:text-brand-dark normal-case tracking-normal"
                  >
                    Clear
                  </button>
                }
              />
              <ExpenseList>
                {selectedItems.map((e) => (
                  <ExpenseRow
                    key={e.id}
                    expense={e}
                    categories={categoryMap}
                    nameById={nameById}
                    memberCount={memberCount}
                    onOpen={e.created_by === currentUserId ? onOpen : undefined}
                  />
                ))}
              </ExpenseList>
            </section>
          ) : (
            total > 0 && (
              <p className="hidden lg:block px-1 pt-5 text-[13px] text-muted">
                Select a day on the calendar to see what was spent.
              </p>
            )
          )}
        </div>
      </div>
    </>
  )
}
