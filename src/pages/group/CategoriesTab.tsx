import { useMemo } from 'react'
import DateRangeBar from '../../components/DateRangeBar'
import EmptyState from '../../components/EmptyState'
import SectionHead from '../../components/SectionHead'
import CategoryDot from '../../components/CategoryDot'
import { ChartIcon, ChevronRightIcon, PlusIcon } from '../../components/Icon'
import { UNCATEGORIZED_COLOR } from '../../lib/categories'
import { inRange, rangeLabel, shiftRange } from '../../lib/dateRange'
import type { DateRange } from '../../lib/dateRange'
import { formatUSD, formatUSDShort } from '../../lib/money'
import { describeSplit } from '../../lib/split'
import type {
  ExpenseCategory,
  Group,
  GroupMember,
} from '../../lib/database.types'
import { UNCATEGORIZED } from './types'
import type { ExpenseWithSplits } from './types'

const DONUT_RADIUS = 52
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS

type Slice = {
  id: string
  name: string
  color: string
  icon: string | null
  category: ExpenseCategory | null
  total: number
  previous: number
  count: number
}

type Props = {
  expenses: ExpenseWithSplits[]
  categories: ExpenseCategory[]
  group: Group
  members: GroupMember[]
  range: DateRange
  setRange: (range: DateRange) => void
  earliest: string | null
  latest: string | null
  onEditCategory: (category: ExpenseCategory) => void
  onNewCategory: () => void
  onDrillDown: (categoryId: string) => void
}

export default function CategoriesTab({
  expenses,
  categories,
  group,
  members,
  range,
  setRange,
  earliest,
  latest,
  onEditCategory,
  onNewCategory,
  onDrillDown,
}: Props) {

  const { slices, total, count } = useMemo(() => {
    const sum = (period: DateRange | null) => {
      const totals: Record<string, number> = {}
      const counts: Record<string, number> = {}
      if (period === null) return { totals, counts }
      for (const e of expenses) {
        if (!inRange(e.spent_at, period)) continue
        const id = e.category_id ?? UNCATEGORIZED
        totals[id] = (totals[id] ?? 0) + Number(e.amount)
        counts[id] = (counts[id] ?? 0) + 1
      }
      return { totals, counts }
    }

    const current = sum(range)
    // The like-for-like period before this one (last month, the same stretch
    // of last year, …). Open-ended ranges have none, so show no change.
    const previous = sum(shiftRange(range, -1))

    const rows: Slice[] = categories.map((c) => ({
      id: c.id,
      name: c.name,
      color: c.color,
      icon: c.icon,
      category: c,
      total: current.totals[c.id] ?? 0,
      previous: previous.totals[c.id] ?? 0,
      count: current.counts[c.id] ?? 0,
    }))

    if (current.totals[UNCATEGORIZED]) {
      rows.push({
        id: UNCATEGORIZED,
        name: 'Uncategorized',
        color: UNCATEGORIZED_COLOR,
        icon: null,
        category: null,
        total: current.totals[UNCATEGORIZED],
        previous: previous.totals[UNCATEGORIZED] ?? 0,
        count: current.counts[UNCATEGORIZED] ?? 0,
      })
    }

    const withSpend = rows
      .filter((r) => r.total > 0)
      .sort((a, b) => b.total - a.total)

    return {
      slices: withSpend,
      total: withSpend.reduce((s, r) => s + r.total, 0),
      count: withSpend.reduce((s, r) => s + r.count, 0),
    }
  }, [expenses, categories, range])

  // Donut arcs, each offset to start where the previous one ended.
  const arcs = useMemo(() => {
    const out: { id: string; color: string; dash: string; offset: number }[] = []
    let consumed = 0
    for (const s of slices) {
      const fraction = total > 0 ? s.total / total : 0
      out.push({
        id: s.id,
        color: s.color,
        dash: `${fraction * DONUT_CIRCUMFERENCE} ${DONUT_CIRCUMFERENCE}`,
        offset: -consumed * DONUT_CIRCUMFERENCE,
      })
      consumed += fraction
    }
    return out
  }, [slices, total])

  return (
    <>
      <DateRangeBar
        range={range}
        setRange={setRange}
        earliest={earliest}
        latest={latest}
      />

      <div className="lg:mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-8">
        <div className="min-w-0">
          <div className="mt-4 lg:mt-0 card rounded-3xl flex items-center gap-4 sm:gap-7 p-4 sm:p-6">
            <div className="relative shrink-0 w-[132px] h-[132px] sm:w-[164px] sm:h-[164px]">
              <svg
                viewBox="0 0 132 132"
                className="w-full h-full"
                role="img"
                aria-label={`${formatUSD(total)} across ${slices.length} categor${slices.length === 1 ? 'y' : 'ies'}`}
              >
                <circle
                  cx="66"
                  cy="66"
                  r={DONUT_RADIUS}
                  fill="none"
                  stroke="#EFEBE2"
                  strokeWidth="17"
                />
                {arcs.map((arc) => (
                  <circle
                    key={arc.id}
                    cx="66"
                    cy="66"
                    r={DONUT_RADIUS}
                    fill="none"
                    stroke={arc.color}
                    strokeWidth="17"
                    strokeDasharray={arc.dash}
                    strokeDashoffset={arc.offset}
                    transform="rotate(-90 66 66)"
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono tabular text-[22px] sm:text-[26px] font-semibold tracking-tight text-ink">
                  {formatUSDShort(total)}
                </span>
                <span className="text-[10px] sm:text-[11px] text-muted">
                  {count} expense{count === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            <ul className="flex-1 min-w-0 flex flex-col gap-1.5 sm:gap-2">
              {slices.slice(0, 5).map((s) => (
                <li
                  key={s.id}
                  className="flex items-center gap-2 text-xs sm:text-[13.5px]"
                >
                  <span
                    className="w-2 h-2 sm:w-2.5 sm:h-2.5 shrink-0 rounded-full"
                    style={{ background: s.color }}
                  />
                  <span className="flex-1 min-w-0 truncate text-ink/80">
                    {s.name}
                  </span>
                  <span className="font-mono tabular text-[11px] sm:text-xs font-semibold text-muted">
                    {total > 0 ? Math.round((s.total / total) * 100) : 0}%
                  </span>
                </li>
              ))}
              {slices.length > 5 && (
                <li className="flex items-center gap-2 text-xs sm:text-[13.5px]">
                  <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 shrink-0 rounded-full bg-[#C9C5BC]" />
                  <span className="flex-1 min-w-0 truncate text-ink/80">
                    Others
                  </span>
                  <span className="font-mono tabular text-[11px] sm:text-xs font-semibold text-muted">
                    {Math.round(
                      (slices.slice(5).reduce((s, r) => s + r.total, 0) /
                        total) *
                        100,
                    )}
                    %
                  </span>
                </li>
              )}
              {slices.length === 0 && (
                <li className="text-xs sm:text-sm text-muted">
                  No spending yet
                </li>
              )}
            </ul>
          </div>

          <SectionHead label="Breakdown" trailing={rangeLabel(range)} />
          {slices.length === 0 ? (
            <EmptyState
              icon={ChartIcon}
              title="No spending in this period"
              body="Category totals will appear here."
            />
          ) : (
            <ul className="card rounded-2xl divide-y divide-line overflow-hidden">
              {slices.map((s) => {
                const share = total > 0 ? (s.total / total) * 100 : 0
                const change =
                  s.previous > 0
                    ? ((s.total - s.previous) / s.previous) * 100
                    : null
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => onDrillDown(s.id)}
                      className="w-full flex gap-3 px-3.5 py-3.5 text-left transition-colors hover:bg-black/[.03] active:bg-black/[.05] -outline-offset-2"
                    >
                      <CategoryDot color={s.color} icon={s.icon} size={38} />
                      <span className="flex-1 min-w-0 flex flex-col gap-1.5">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="text-[14.5px] font-semibold text-ink truncate">
                            {s.name}
                          </span>
                          <span className="font-mono tabular text-[14px] font-semibold text-ink">
                            {formatUSD(s.total)}
                          </span>
                        </span>
                        <span className="block h-[5px] rounded-full bg-black/[.055] overflow-hidden">
                          <span
                            className="block h-full rounded-full"
                            style={{ width: `${share}%`, background: s.color }}
                          />
                        </span>
                        <span className="flex justify-between gap-2 text-[11.5px] text-muted">
                          <span className="truncate">
                            {s.count} expense{s.count === 1 ? '' : 's'}
                            {s.category
                              ? ` · ${describeSplit(s.category, group, members)}`
                              : ''}
                          </span>
                          {change !== null && (
                            <span
                              className={`shrink-0 font-semibold ${
                                change > 0 ? 'text-accent-dark' : 'text-brand'
                              }`}
                            >
                              {change > 0 ? '+' : ''}
                              {change.toFixed(0)}%
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="min-w-0">
          <SectionHead label="Manage categories" className="pt-6 lg:pt-1" />
          <ul className="card rounded-2xl divide-y divide-line overflow-hidden">
            {categories.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onEditCategory(c)}
                  className="w-full flex items-center gap-3 px-3.5 py-3 text-left text-muted transition-colors hover:bg-black/[.03] active:bg-black/[.05] -outline-offset-2"
                >
                  <CategoryDot color={c.color} icon={c.icon} size={34} />
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="text-sm font-semibold text-ink truncate">
                      {c.name}
                    </span>
                    <span className="text-[11.5px] truncate">
                      {describeSplit(c, group, members)}
                    </span>
                  </span>
                  <ChevronRightIcon size={17} />
                </button>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={onNewCategory}
            className="w-full mt-2.5 flex items-center justify-center gap-2 py-3 rounded-2xl border-[1.4px] border-dashed border-black/[.16] text-[13.5px] font-semibold text-muted transition hover:border-brand hover:text-brand hover:bg-brand/[.04] min-h-[48px]"
          >
            <PlusIcon size={17} /> New category
          </button>
        </div>
      </div>
    </>
  )
}
