import { useMemo, useState } from 'react'
import DateRangeBar from '../../components/DateRangeBar'
import EmptyState from '../../components/EmptyState'
import {
  CloseIcon,
  DownloadIcon,
  ReceiptIcon,
  SearchIcon,
} from '../../components/Icon'
import ExpenseRow, { ExpenseList } from './ExpenseRow'
import { UNCATEGORIZED_COLOR, withAlpha } from '../../lib/categories'
import { formatDayShort, formatWeekday, todayISO } from '../../lib/dates'
import { downloadCsv, expensesToCsv, exportFilename } from '../../lib/csv'
import { inRange, presetRange, rangeLabel } from '../../lib/dateRange'
import type { DateRange } from '../../lib/dateRange'
import { matchesQuery } from '../../lib/expenseSearch'
import { formatUSD } from '../../lib/money'
import type { ExpenseCategory } from '../../lib/database.types'
import { UNCATEGORIZED } from './types'
import type { CategoryMap, ExpenseWithSplits } from './types'

type Props = {
  /** Used to name the exported file. */
  groupName: string
  expenses: ExpenseWithSplits[]
  categories: ExpenseCategory[]
  categoryMap: CategoryMap
  nameById: Record<string, string>
  memberCount: number
  currentUserId: string | undefined
  range: DateRange
  setRange: (range: DateRange) => void
  earliest: string | null
  latest: string | null
  filterCategoryId: string | null
  setFilterCategoryId: (id: string | null) => void
  onOpen: (expense: ExpenseWithSplits) => void
}

export default function ExpensesTab({
  groupName,
  expenses,
  categories,
  categoryMap,
  nameById,
  memberCount,
  currentUserId,
  range,
  setRange,
  earliest,
  latest,
  filterCategoryId,
  setFilterCategoryId,
  onOpen,
}: Props) {
  const [query, setQuery] = useState('')
  const searching = query.trim() !== ''

  const inPeriod = useMemo(
    () =>
      expenses
        .filter((e) => inRange(e.spent_at, range))
        .sort(
          (a, b) =>
            b.spent_at.localeCompare(a.spent_at) ||
            b.created_at.localeCompare(a.created_at),
        ),
    [expenses, range],
  )

  const { rows, matchesAnywhere } = useMemo(() => {
    const matches = (e: ExpenseWithSplits) =>
      matchesQuery(
        {
          description: e.description,
          amount: e.amount,
          categoryName: e.category_id
            ? (categoryMap[e.category_id]?.name ?? '')
            : 'Uncategorized',
          payerName: nameById[e.paid_by] ?? '',
        },
        query,
      )
    return {
      rows: inPeriod.filter(
        (e) =>
          (!filterCategoryId ||
            (filterCategoryId === UNCATEGORIZED
              ? e.category_id === null
              : e.category_id === filterCategoryId)) &&
          matches(e),
      ),
      // How many the search would find with no date range or category in
      // the way — offered as a way out when the current view comes up empty.
      matchesAnywhere: query.trim() === '' ? 0 : expenses.filter(matches).length,
    }
  }, [expenses, inPeriod, filterCategoryId, query, categoryMap, nameById])

  function exportRows() {
    downloadCsv(
      exportFilename(groupName, range.from, range.to),
      expensesToCsv(rows, nameById, categoryMap),
    )
  }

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
  const periodTotal = inPeriod.reduce((s, e) => s + Number(e.amount), 0)
  const filterName =
    filterCategoryId === UNCATEGORIZED
      ? 'Uncategorized'
      : filterCategoryId
        ? (categoryMap[filterCategoryId]?.name ?? 'Category')
        : 'Total'

  // Filter options: only categories with spend in the period, biggest first in
  // the desktop panel and in the group's own order on the chip rail.
  const filters = useMemo(() => {
    const totals = new Map<string | null, number>()
    for (const e of inPeriod) {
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
  }, [inPeriod, categories])

  const periodLabel = rangeLabel(range)
  // Day headings only need a year once the list reaches outside this one.
  const thisYear = todayISO().slice(0, 4)
  const showYear = rows.some((e) => e.spent_at.slice(0, 4) !== thisYear)
  const spanDays = new Set(rows.map((e) => e.spent_at)).size

  const toggleFilter = (id: string) =>
    setFilterCategoryId(filterCategoryId === id ? null : id)

  return (
    <>
      <DateRangeBar
        range={range}
        setRange={setRange}
        earliest={earliest}
        latest={latest}
      />

      {/* Search + export. Both act on what the range and category filter
          leave in view. */}
      <div className="mt-3 lg:mt-5 flex items-center gap-2">
        <label className="relative flex-1 min-w-0 flex items-center">
          <span className="sr-only">Search expenses</span>
          <SearchIcon
            size={17}
            className="absolute left-3.5 text-muted pointer-events-none"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search description, person, amount…"
            enterKeyHint="search"
            className="field !pl-10 !pr-10 !rounded-full [&::-webkit-search-cancel-button]:hidden"
          />
          {searching && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-1.5 w-9 h-9 grid place-items-center rounded-full text-muted hover:text-ink hover:bg-black/5 transition"
            >
              <CloseIcon size={16} />
            </button>
          )}
        </label>
        <button
          type="button"
          onClick={exportRows}
          disabled={rows.length === 0}
          aria-label={`Export ${rows.length} expense${rows.length === 1 ? '' : 's'} as CSV`}
          title="Export what’s listed as a CSV file"
          className="btn btn-secondary shrink-0 !px-3.5 sm:!px-4"
        >
          <DownloadIcon size={18} />
          <span className="hidden sm:inline">Export</span>
        </button>
      </div>

      <div className="lg:mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-8">
        <div className="min-w-0">
          {/* Phone + tablet: running total and a chip rail. Desktop moves
              both into the side panel. */}
          <div className="lg:hidden">
            <div className="flex items-baseline justify-between gap-3 px-1 pt-4 pb-3">
              <span className="eyebrow truncate">
                {filterName} · {periodLabel}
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
            <>
              <EmptyState
                icon={ReceiptIcon}
                title={
                  searching
                    ? 'No matches'
                    : filterCategoryId
                      ? 'Nothing in this category'
                      : 'Nothing logged in this period'
                }
                body={
                  searching
                    ? matchesAnywhere > 0
                      ? `Nothing in this view matches “${query.trim()}”.`
                      : `Nothing matches “${query.trim()}”.`
                    : expenses.length === 0
                      ? 'Add the first expense to get started.'
                      : 'Try a wider date range, or add an expense.'
                }
              />
              {searching && matchesAnywhere > 0 && (
                <div className="-mt-6 pb-8 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setRange(presetRange('all-time'))
                      setFilterCategoryId(null)
                    }}
                    className="btn btn-secondary"
                  >
                    Show {matchesAnywhere} match
                    {matchesAnywhere === 1 ? '' : 'es'} from all time
                  </button>
                </div>
              )}
            </>
          ) : (
            days.map((day) => (
              <section key={day.date} className="mb-5">
                <div className="eyebrow flex items-baseline justify-between gap-3 px-1 pb-2">
                  <h2 className="truncate">
                    {formatWeekday(day.date)}, {formatDayShort(day.date)}
                    {showYear && `, ${day.date.slice(0, 4)}`}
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
            {filterName} · {periodLabel}
          </span>
          <div className="mt-1 font-mono tabular text-[30px] font-semibold leading-tight tracking-tight text-ink">
            {formatUSD(total)}
          </div>
          <div className="text-xs text-muted">
            {rows.length} expense{rows.length === 1 ? '' : 's'}
            {spanDays > 1 && ` across ${spanDays} days`}
          </div>

          {filters.length > 0 && (
            <>
              <div className="eyebrow mt-5 mb-1.5">Filter by category</div>
              <ul className="flex flex-col gap-0.5 -mx-2">
                <FilterRow
                  label="All categories"
                  amount={periodTotal}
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
