import { useMemo } from 'react'
import EmptyState from '../../components/EmptyState'
import Avatar from '../../components/Avatar'
import SectionHead from '../../components/SectionHead'
import { ArrowRightIcon, CheckIcon, TrashIcon } from '../../components/Icon'
import { greedyPairing } from '../../lib/settlement'
import { formatUSD } from '../../lib/money'
import type { GroupMember, Payment } from '../../lib/database.types'
import type { ExpenseWithSplits } from './types'

type Props = {
  expenses: ExpenseWithSplits[]
  payments: Payment[]
  members: GroupMember[]
  nameById: Record<string, string>
  currentUserId: string | undefined
  onRecordPayment: () => void
  onDeletePayment: (id: string) => void
}

export default function SettleTab({
  expenses,
  payments,
  members,
  nameById,
  currentUserId,
  onRecordPayment,
  onDeletePayment,
}: Props) {
  const { balanceCents, transfers, totalSpent } = useMemo(() => {
    // Track balances only for current members. Expenses or payments involving
    // removed members may leave a residual that the settlement algorithm
    // absorbs.
    const memberIds = new Set(members.map((m) => m.user_id))
    const dollars: Record<string, number> = {}
    for (const m of members) dollars[m.user_id] = 0
    let total = 0
    for (const e of expenses) {
      const amt = Number(e.amount)
      total += amt
      if (memberIds.has(e.paid_by)) dollars[e.paid_by] += amt
      for (const s of e.splits) {
        if (memberIds.has(s.user_id))
          dollars[s.user_id] -= Number(s.share_amount)
      }
    }
    for (const p of payments) {
      const amt = Number(p.amount)
      if (memberIds.has(p.paid_by)) dollars[p.paid_by] += amt
      if (memberIds.has(p.paid_to)) dollars[p.paid_to] -= amt
    }
    const settlement = greedyPairing(dollars)
    return {
      balanceCents: settlement.balances,
      transfers: settlement.transfers,
      totalSpent: total,
    }
  }, [expenses, payments, members])

  const yourCents = currentUserId ? (balanceCents[currentUserId] ?? 0) : 0
  const magnitudeTotal =
    members.reduce((s, m) => s + Math.abs(balanceCents[m.user_id] ?? 0), 0) || 1

  const settled = yourCents === 0
  const anyDeletable = payments.some((p) => p.created_by === currentUserId)

  return (
    <div className="pt-3 lg:pt-0 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
      <div className="min-w-0">
        <div className="card rounded-3xl flex flex-col p-5">
          <span className="eyebrow">
            {settled
              ? "You're all settled"
              : yourCents > 0
                ? "You're owed"
                : 'You owe'}
          </span>
          <span
            className={`font-mono tabular text-[34px] font-semibold leading-tight tracking-tight mt-0.5 mb-4 ${
              settled
                ? 'text-ink'
                : yourCents > 0
                  ? 'text-brand'
                  : 'text-accent-dark'
            }`}
          >
            {formatUSD(Math.abs(yourCents) / 100)}
          </span>
          <div className="flex gap-1 h-2" aria-hidden="true">
            {members.map((m) => {
              const cents = balanceCents[m.user_id] ?? 0
              return (
                <span
                  key={m.user_id}
                  className={`rounded-full min-w-[6px] ${
                    cents >= 0 ? 'bg-brand' : 'bg-accent'
                  }`}
                  style={{ flex: Math.abs(cents) / magnitudeTotal }}
                />
              )
            })}
          </div>
          <div className="mt-2.5 flex gap-4 text-[11.5px] text-muted">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-brand" /> Owed
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-accent" /> Owes
            </span>
            <span className="ml-auto">
              Group spend{' '}
              <span className="font-mono tabular font-semibold text-ink/75">
                {formatUSD(totalSpent)}
              </span>
            </span>
          </div>
        </div>

        <SectionHead label="Balances" />
        <ul className="card rounded-2xl divide-y divide-line overflow-hidden">
          {members.map((m) => {
            const cents = balanceCents[m.user_id] ?? 0
            const state = cents > 0 ? 'is owed' : cents < 0 ? 'owes' : 'settled'
            const color =
              cents > 0
                ? 'text-brand'
                : cents < 0
                  ? 'text-accent-dark'
                  : 'text-muted'
            return (
              <li
                key={m.user_id}
                className="flex items-center gap-3 px-3.5 py-3 min-h-[56px]"
              >
                <Avatar name={m.display_name} size={34} />
                <span className="flex-1 min-w-0 text-[14.5px] font-semibold text-ink truncate">
                  {m.display_name}
                  {m.user_id === currentUserId && (
                    <span className="ml-1.5 font-normal text-muted">(you)</span>
                  )}
                  {m.is_placeholder && (
                    <span className="ml-1.5 font-normal text-muted">
                      (hasn’t joined)
                    </span>
                  )}
                </span>
                <span className={`text-[13px] shrink-0 ${color}`}>
                  {state === 'settled' ? (
                    'settled'
                  ) : (
                    <>
                      {state}{' '}
                      <b className="font-mono tabular font-semibold">
                        {formatUSD(Math.abs(cents) / 100)}
                      </b>
                    </>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="min-w-0">
        <SectionHead
          label="Suggested transfers"
          trailing={`${transfers.length} to settle`}
          className="pt-6 lg:pt-1"
        />
        {transfers.length === 0 ? (
          <div className="card rounded-2xl">
            <EmptyState
              icon={CheckIcon}
              title="Everyone's settled"
              body="No transfers needed."
            />
          </div>
        ) : (
          <ul className="card rounded-2xl divide-y divide-line overflow-hidden">
            {transfers.map((t, i) => (
              <li
                key={i}
                className="flex items-center gap-2.5 px-3.5 py-3 text-muted min-h-[56px]"
              >
                <span className="flex-1 min-w-0 flex items-center gap-2">
                  <Avatar name={nameById[t.from] ?? '?'} size={28} />
                  <span className="min-w-0 text-[13.5px] font-semibold text-ink truncate">
                    {nameById[t.from] ?? t.from}
                  </span>
                  <ArrowRightIcon size={15} className="shrink-0" />
                  <Avatar name={nameById[t.to] ?? '?'} size={28} />
                  <span className="min-w-0 text-[13.5px] font-semibold text-ink truncate">
                    {nameById[t.to] ?? t.to}
                  </span>
                </span>
                <span className="shrink-0 font-mono tabular text-[14px] font-semibold text-ink">
                  {formatUSD(t.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}

        <button
          type="button"
          onClick={onRecordPayment}
          className="btn btn-primary w-full mt-4 !min-h-[48px]"
        >
          Record a payment
        </button>

        <SectionHead label="Payments" trailing={`${payments.length} logged`} />
        {payments.length === 0 ? (
          <p className="px-1 text-sm text-muted">
            Payments you record show up here and are folded into the balances.
          </p>
        ) : (
          <ul className="card rounded-2xl divide-y divide-line overflow-hidden">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-3.5 py-3">
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-ink truncate">
                    <span className="font-semibold">
                      {nameById[p.paid_by] ?? 'Unknown'}
                    </span>
                    <span className="text-muted"> paid </span>
                    <span className="font-semibold">
                      {nameById[p.paid_to] ?? 'Unknown'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-muted truncate">
                    {formatTimestamp(p.created_at)}
                    {p.note?.trim() ? ` · ${p.note}` : ''}
                  </div>
                </div>
                <div className="font-mono tabular text-sm font-semibold text-ink shrink-0">
                  {formatUSD(Number(p.amount))}
                </div>
                {p.created_by === currentUserId ? (
                  <button
                    type="button"
                    onClick={() => onDeletePayment(p.id)}
                    aria-label="Delete payment"
                    className="-mr-1.5 w-10 h-10 shrink-0 grid place-items-center rounded-full text-muted hover:text-danger hover:bg-danger/10 transition"
                  >
                    <TrashIcon size={16} />
                  </button>
                ) : (
                  // Keeps the amounts in one column when only some rows can
                  // be deleted.
                  anyDeletable && <span className="-mr-1.5 w-10 shrink-0" />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

/** `2026-11-03T10:00:00Z` -> `Nov 3, 2026`, in the viewer's own timezone. */
function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}
