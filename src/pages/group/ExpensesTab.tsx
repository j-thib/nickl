import { useMemo } from 'react'
import MonthBar from '../../components/MonthBar'
import EmptyState from '../../components/EmptyState'
import { ReceiptIcon } from '../../components/Icon'
import ExpenseRow, { ExpenseList } from './ExpenseRow'
import { UNCATEGORIZED_COLOR, withAlpha } from '../../lib/categories'
import { formatDayShort, formatWeekday, monthKey, monthLabel } from '../../lib/dates'
import { formatUSD } from '../../lib/money'
import type { ExpenseCategory } from '../../lib/database.types'
import { UNCATEGORIZED } from './types'
import type { CategoryMap, ExpenseWithSplits } from './types'

type Props = {
  expenses: ExpenseWithSplits[]
  categories: ExpenseCategory[]
  categoryMap: CategoryMap
  nameById: Record<string, string>
  memberCount: number
  currentUserId: string | undefined
  month: string
  setMonth: (month: string) => void
  months: string[]
  filterCategoryId: string | null
  setFilterCategoryId: (id: string | null) => void
  onOpen: (expense: ExpenseWithSplits) => void
}

export default function ExpensesTab({
  expenses,
  categories,
  categoryMap,
  nameById,
  memberCount,
  currentUserId,
  month,
  setMonth,
  months,
  filterCategoryId,
  setFilterCategoryId,
  onOpen,
}: Props) {
  const inMonth = useMemo(
    () =>
      expenses
        .filter((e) => monthKey(e.spent_at) === month)
        .sort(
          (a, b) =>
            b.spent_at.localeCompare(a.spent_at) ||
            b.created_at.localeCompare(a.created_at),
        ),
    [expenses, month],
  )

  const rows = useMemo(() => {
    if (!filterCategoryId) return inMonth
    if (filterCategoryId === UNCATEGORIZED)
      return inMonth.filter((e) => e.category_id === null)
    return inMonth.filter((e) => e.category_id === filterCategoryId)
  }, [inMonth, filterCategoryId])

  // Consecutive same-day expenses share a header.
  const days = useMemo(() => {
    const out: { date: string; items: ExpenseWithSplits[] }[] = []
    for (const e of rows) {
      const last = out[out.length - 1]
      if (last && last.date === e.spent_at) last.items.push(e)
      else out.push({ date: e.spent_at, items: [e] })
    }
    return out
  }, [rows])

  const total = rows.reduce((s, e) => s + Number(e.amount), 0)
  const monthTotal = inMonth.reduce((s, e) => s + Number(e.amount), 0)
  const filterName =
    filterCategoryId === UNCATEGORIZED
      ? 'Uncategorized'
      : filterCategoryId
        ? (categoryMap[filterCategoryId]?.name ?? 'Category')
        : 'Total'

  // Filter options: only categories with spend this month, biggest first in
  // the desktop panel and in the group's own order on the chip rail.
  const filters = useMemo(() => {
    const totals = new Map<string | null, number>()
    for (const e of inMonth) {
      totals.set(e.category_id, (totals.get(e.category_id) ?? 0) + Number(e.amount))
    }
    const out: { id: string; name: string; color?: string; total: number }[] =
      categories
        .filter((c) => totals.has(c.id))
        .map((c) => ({
          id: c.id,
          name: c.name,
          color: c.color,
          total: totals.get(c.id) ?? 0,
        }))
    if (totals.has(null)) {
      out.push({
        id: UNCATEGORIZED,
        name: 'Uncategorized',
        total: totals.get(null) ?? 0,
      })
    }
    return out
  }, [inMonth, categories])

  const toggleFilter = (id: string) =>
    setFilterCategoryId(filterCategoryId === id ? null : id)

  return (
    <>
      <MonthBar month={month} setMonth={setMonth} months={months} />

      <div className="lg:mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-8">
        <div className="min-w-0">
          {/* Phone + tablet: running total and a chip rail. Desktop moves
              both into the side panel. */}
          <div className="lg:hidden">
            <div className="flex items-baseline justify-between gap-3 px-1 pt-4 pb-3">
              <span className="eyebrow truncate">
                {filterName} · {monthLabel(month)}
              </span>
              <span className="font-mono tabular text-[22px] font-semibold tracking-tight text-ink">
                {formatUSD(total)}
              </span>
            </div>

            <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:-mx-6 sm:px-6 pb-4">
              <FilterChip
                label="All"
                active={!filterCategoryId}
                onClick={() => setFilterCategoryId(null)}
              />
              {filters.map((f) => (
                <FilterChip
                  key={f.id}
                  label={f.name}
                  color={f.color}
                  active={filterCategoryId === f.id}
                  onClick={() => toggleFilter(f.id)}
                />
              ))}
            </div>
          </div>

          {days.length === 0 ? (
            <EmptyState
              icon={ReceiptIcon}
              title="Nothing logged this month"
              body="Add the first expense to get started."
            />
          ) : (
            days.map((day) => (
              <section key={day.date} className="mb-5">
                <div className="eyebrow flex items-baseline justify-between gap-3 px-1 pb-2">
                  <h2 className="truncate">
                    {formatWeekday(day.date)}, {formatDayShort(day.date)}
                  </h2>
                  <span className="shrink-0 font-mono tabular tracking-normal">
                    {formatUSD(day.items.reduce((s, e) => s + Number(e.amount), 0))}
                  </span>
                </div>
                <ExpenseList>
                  {day.items.map((e) => (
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
            ))
          )}
        </div>

        <aside className="hidden lg:block sticky top-8 card rounded-3xl p-5">
          <span className="eyebrow">
            {filterName} · {monthLabel(month)}
          </span>
          <div className="mt-1 font-mono tabular text-[30px] font-semibold leading-tight tracking-tight text-ink">
            {formatUSD(total)}
          </div>
          <div className="text-xs text-muted">
            {rows.length} expense{rows.length === 1 ? '' : 's'}
          </div>

          {filters.length > 0 && (
            <>
              <div className="eyebrow mt-5 mb-1.5">Filter by category</div>
              <ul className="flex flex-col gap-0.5 -mx-2">
                <FilterRow
                  label="All categories"
                  amount={monthTotal}
                  active={!filterCategoryId}
                  onClick={() => setFilterCategoryId(null)}
                />
                {[...filters]
                  .sort((a, b) => b.total - a.total)
                  .map((f) => (
                    <FilterRow
                      key={f.id}
                      label={f.name}
                      color={f.color ?? UNCATEGORIZED_COLOR}
                      amount={f.total}
                      active={filterCategoryId === f.id}
                      onClick={() => toggleFilter(f.id)}
                    />
                  ))}
              </ul>
            </>
          )}
        </aside>
      </div>
    </>
  )
}

/** One line of the desktop filter panel: swatch, name, amount. */
function FilterRow({
  label,
  color,
  amount,
  active,
  onClick,
}: {
  label: string
  color?: string
  amount: number
  active: boolean
  onClick: () => void
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={`w-full flex items-center gap-2.5 px-2 py-2 rounded-xl text-left text-[13.5px] transition-colors ${
          active
            ? 'bg-black/[.055] font-semibold text-ink'
            : 'text-ink/75 hover:bg-black/[.03] hover:text-ink'
        }`}
      >
        <span
          className="w-2.5 h-2.5 shrink-0 rounded-full"
          style={{ background: color ?? 'var(--color-ink)' }}
        />
        <span className="flex-1 min-w-0 truncate">{label}</span>
        <span className="shrink-0 font-mono tabular text-[12.5px] text-muted">
          {formatUSD(amount)}
        </span>
      </button>
    </li>
  )
}

function FilterChip({
  label,
  color,
  active,
  onClick,
}: {
  label: string
  color?: string
  active: boolean
  onClick: () => void
}) {
  const style = color
    ? active
      ? { background: color, borderColor: color, color: '#FAFAF8' }
      : { borderColor: withAlpha(color, 0.35), color }
    : undefined

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      style={style}
      className={`shrink-0 px-3.5 py-2 rounded-full border text-[12.5px] font-semibold whitespace-nowrap transition ${
        active && !color
          ? 'bg-ink border-ink text-card'
          : 'bg-card border-line text-muted hover:text-ink'
      }`}
    >
      {label}
    </button>
  )
}
