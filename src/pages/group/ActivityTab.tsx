import { useMemo } from 'react'
import Avatar from '../../components/Avatar'
import EmptyState from '../../components/EmptyState'
import SectionHead from '../../components/SectionHead'
import { ArrowRightIcon, ClockIcon } from '../../components/Icon'
import { canRestore, describeActivity } from '../../lib/activity'
import type { ActivityEntry } from '../../lib/activity'
import { MONTH_ABBR, WEEKDAY_ABBR } from '../../lib/dates'
import { formatUSD } from '../../lib/money'
import type { Payment } from '../../lib/database.types'
import type { ExpenseWithSplits } from './types'

type Props = {
  entries: ActivityEntry[]
  /** Set when the log couldn't be loaded; the rest of the group still works. */
  error: string | null
  nameById: Record<string, string>
  currentUserId: string | undefined
  expenses: ExpenseWithSplits[]
  payments: Payment[]
  onOpenExpense: (expense: ExpenseWithSplits) => void
  onRestoreExpense: (expense: ExpenseWithSplits) => void
  onRestorePayment: (payment: Payment) => void
}

export default function ActivityTab({
  entries,
  error,
  nameById,
  currentUserId,
  expenses,
  payments,
  onOpenExpense,
  onRestoreExpense,
  onRestorePayment,
}: Props) {
  const expenseById = useMemo(
    () => new Map(expenses.map((e) => [e.id, e])),
    [expenses],
  )
  const existingIds = useMemo(
    () => new Set([...expenses.map((e) => e.id), ...payments.map((p) => p.id)]),
    [expenses, payments],
  )

  const days = useMemo(() => {
    const groups: { key: string; label: string; entries: ActivityEntry[] }[] = []
    for (const entry of entries) {
      const key = localDayKey(new Date(entry.created_at))
      const last = groups[groups.length - 1]
      if (last?.key === key) last.entries.push(entry)
      else groups.push({ key, label: dayLabel(key), entries: [entry] })
    }
    return groups
  }, [entries])

  if (error) {
    return (
      <div role="alert" className="alert-error mt-3 lg:mt-0">
        Couldn’t load the activity log: {error}
      </div>
    )
  }

  if (entries.length === 0) {
    return (
      <div className="card rounded-2xl mt-3 lg:mt-0 lg:max-w-[720px]">
        <EmptyState
          icon={ClockIcon}
          title="No activity yet"
          body="Expenses and payments that are added, edited or deleted will be listed here."
        />
      </div>
    )
  }

  return (
    <div className="lg:max-w-[720px]">
      {days.map((day, i) => (
        <section key={day.key}>
          <SectionHead
            label={day.label}
            className={i === 0 ? 'pt-4 lg:pt-0' : 'pt-6'}
          />
          <ul className="card rounded-2xl divide-y divide-line overflow-hidden">
            {day.entries.map((entry) => {
              const { actor, verb, subject } = describeActivity(
                entry,
                nameById,
                currentUserId,
              )
              const d = entry.details
              const openable = entry.entity_id
                ? expenseById.get(entry.entity_id)
                : undefined
              const restorable = canRestore(entry, currentUserId, existingIds)
              const actorName =
                nameById[entry.actor_id] ?? (actor === 'You' ? 'You' : '?')

              return (
                <li key={entry.id} className="flex gap-3 px-3.5 py-3">
                  <Avatar name={actorName} size={34} />
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] leading-snug text-ink">
                      <span className="font-semibold">{actor}</span>{' '}
                      <span className="text-muted">{verb}</span>{' '}
                      {openable ? (
                        <button
                          type="button"
                          onClick={() => onOpenExpense(openable)}
                          className="font-semibold underline decoration-line-strong underline-offset-2 hover:decoration-ink/50 text-left"
                        >
                          {subject}
                        </button>
                      ) : (
                        <span className="font-semibold">{subject}</span>
                      )}
                    </p>

                    {d.changes && d.changes.length > 0 && (
                      <ul className="mt-1.5 flex flex-col gap-1">
                        {d.changes.map((c, j) => (
                          <li
                            key={j}
                            className="text-[12px] leading-snug text-muted"
                          >
                            <span className="font-semibold text-ink/70">
                              {c.label}
                            </span>{' '}
                            <span className="line-through decoration-muted/60">
                              {c.from}
                            </span>
                            <ArrowRightIcon
                              size={11}
                              className="inline-block mx-1 -mt-px"
                            />
                            <span className="sr-only">changed to </span>
                            <span className="text-ink/85">{c.to}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <p className="mt-1 text-[11.5px] text-muted">
                      {formatTime(entry.created_at)}
                    </p>
                  </div>

                  <div className="shrink-0 flex flex-col items-end gap-1.5">
                    {d.amount != null && (
                      <span
                        className={`font-mono tabular text-[13.5px] font-semibold ${
                          entry.action.endsWith('_deleted')
                            ? 'text-muted line-through'
                            : 'text-ink'
                        }`}
                      >
                        {formatUSD(Number(d.amount))}
                      </span>
                    )}
                    {restorable && (
                      <button
                        type="button"
                        onClick={() => {
                          if (d.expense) onRestoreExpense(d.expense)
                          else if (d.payment) onRestorePayment(d.payment)
                        }}
                        className="px-2.5 min-h-[28px] rounded-full border border-line-strong text-[12px] font-semibold text-brand hover:bg-brand/10 transition"
                      >
                        Restore
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** Local calendar day of a timestamp, as `YYYY-MM-DD`. */
function localDayKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${m}-${d}`
}

function dayLabel(key: string): string {
  const now = new Date()
  if (key === localDayKey(now)) return 'Today'
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (key === localDayKey(yesterday)) return 'Yesterday'

  const [y, m, d] = key.split('-').map(Number)
  const weekday = WEEKDAY_ABBR[new Date(y, m - 1, d).getDay()]
  const year = y === now.getFullYear() ? '' : `, ${y}`
  return `${weekday}, ${MONTH_ABBR[m - 1]} ${d}${year}`
}

/** `2026-11-03T15:42:00Z` -> `3:42 PM`, in the viewer's own timezone. */
function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  })
}
