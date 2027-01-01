import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import Sheet from '../../components/Sheet'
import SplitSlider from '../../components/SplitSlider'
import CategoryDot from '../../components/CategoryDot'
import { TrashIcon } from '../../components/Icon'
import { supabase } from '../../lib/supabase'
import { todayISO } from '../../lib/dates'
import { formatPercent, formatUSD } from '../../lib/money'
import {
  describeSplit,
  distributeByShares,
  distributeCents,
  evenWeight,
  inferSplit,
  resolveDefaultWeights,
} from '../../lib/split'
import type { SplitMethod } from '../../lib/split'
import { withAlpha } from '../../lib/categories'
import type {
  ExpenseCategory,
  Group,
  GroupMember,
} from '../../lib/database.types'
import type { ExpenseWithSplits } from './types'

/**
 * A hand-entered split for this one expense: the method and each person's
 * raw input for it (a percentage, a dollar amount, or a number of shares).
 */
type CustomSplit = { method: SplitMethod; inputs: Record<string, string> }

type Props = {
  group: Group
  members: GroupMember[]
  categories: ExpenseCategory[]
  currentUserId: string
  existing: ExpenseWithSplits | null
  /** Pre-selected category for a brand-new expense. */
  defaultCategoryId?: string | null
  /** Pre-filled date (`YYYY-MM-DD`) for a brand-new expense. */
  defaultDate?: string
  onClose: () => void
  onSaved: (expense: ExpenseWithSplits) => void
  onDeleted: (id: string) => void
}

export default function ExpenseSheet({
  group,
  members,
  categories,
  currentUserId,
  existing,
  defaultCategoryId,
  defaultDate,
  onClose,
  onSaved,
  onDeleted,
}: Props) {
  const isEdit = existing !== null

  const [description, setDescription] = useState(existing?.description ?? '')
  const [amount, setAmount] = useState(
    existing ? String(Number(existing.amount)) : '',
  )
  const [paidBy, setPaidBy] = useState(
    existing?.paid_by ??
      members.find((m) => m.user_id === currentUserId)?.user_id ??
      members[0]?.user_id ??
      '',
  )
  const [spentAt, setSpentAt] = useState(
    existing?.spent_at ?? defaultDate ?? todayISO(),
  )
  const [categoryId, setCategoryId] = useState<string | null>(
    existing ? existing.category_id : (defaultCategoryId ?? categories[0]?.id ?? null),
  )
  const [splitBetween, setSplitBetween] = useState<Set<string>>(
    () =>
      new Set(
        existing
          ? existing.splits.map((s) => s.user_id)
          : members.map((m) => m.user_id),
      ),
  )
  const [submitting, setSubmitting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const category = categoryId
    ? (categories.find((c) => c.id === categoryId) ?? null)
    : null

  const selectedIds = useMemo(
    () => members.filter((m) => splitBetween.has(m.user_id)).map((m) => m.user_id),
    [members, splitBetween],
  )

  const defaultWeights = useMemo(
    () =>
      resolveDefaultWeights({
        category,
        group,
        members,
        userIds: selectedIds,
      }),
    [category, group, members, selectedIds],
  )

  // Null means "follow the category / group default".
  const [custom, setCustom] = useState<CustomSplit | null>(() =>
    existing ? deriveCustom(existing, group, members, categories) : null,
  )

  const amountNumber = parseFloat(amount)
  const validAmount = Number.isFinite(amountNumber) && amountNumber > 0
  const totalCents = validAmount ? Math.round(amountNumber * 100) : 0

  // The inputs as numbers; anything blank or unparseable counts as zero.
  const entered = useMemo(() => {
    if (!custom) return undefined
    const out: Record<string, number> = {}
    for (const uid of selectedIds) {
      const parsed = parseFloat(custom.inputs[uid] ?? '')
      out[uid] = Number.isFinite(parsed) && parsed > 0 ? parsed : 0
    }
    return out
  }, [custom, selectedIds])

  /** Each selected person's share in dollars, in `selectedIds` order. */
  function sharesFor(cents: number): number[] {
    if (custom && entered) {
      if (custom.method === 'exact') {
        return selectedIds.map((uid) => Math.round(entered[uid] * 100) / 100)
      }
      if (custom.method === 'shares') {
        return distributeByShares(cents, selectedIds, entered)
      }
      return distributeCents(cents, selectedIds, entered)
    }
    return distributeCents(cents, selectedIds, defaultWeights)
  }

  const shares = sharesFor(totalCents)
  const enteredSum = entered
    ? selectedIds.reduce((s, uid) => s + entered[uid], 0)
    : 0

  // What's wrong with the hand-entered split, if anything. Shown under the
  // inputs as they're typed and again as the error if Save is pressed anyway.
  let splitProblem: string | null = null
  if (custom?.method === 'percent' && Math.abs(enteredSum - 100) > 0.5) {
    splitProblem = `Percentages total ${enteredSum.toFixed(1)}% — must be 100%.`
  } else if (custom?.method === 'exact' && validAmount) {
    const left = totalCents - Math.round(enteredSum * 100)
    if (left > 0) splitProblem = `${formatUSD(left / 100)} still to assign.`
    if (left < 0) splitProblem = `${formatUSD(-left / 100)} over the total.`
  } else if (custom?.method === 'shares' && enteredSum <= 0) {
    splitProblem = 'Give at least one person a share.'
  }

  function toggleSplit(userId: string) {
    const adding = !splitBetween.has(userId)
    setSplitBetween((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) next.delete(userId)
      else next.add(userId)
      return next
    })
    // Shares don't have to add up to anything, so they survive a change in
    // who's involved: a newcomer just starts with one. Percentages and
    // amounts would no longer total correctly, so those start over.
    setCustom((prev) =>
      prev?.method === 'shares'
        ? adding
          ? { ...prev, inputs: { ...prev.inputs, [userId]: '1' } }
          : prev
        : null,
    )
  }

  function pickCategory(id: string) {
    setCategoryId(id)
  }

  /** Switches method, carrying the current result over as the starting point. */
  function pickMethod(next: SplitMethod | 'default') {
    if (next === 'default') {
      setCustom(null)
      return
    }
    if (next === custom?.method) return
    const inputs: Record<string, string> = {}
    selectedIds.forEach((uid, i) => {
      if (next === 'shares') {
        inputs[uid] = '1'
      } else if (next === 'exact') {
        inputs[uid] = totalCents > 0 ? shares[i].toFixed(2) : ''
      } else {
        const percent =
          totalCents > 0 && custom
            ? ((shares[i] * 100) / totalCents) * 100
            : (defaultWeights?.[uid] ?? evenWeight(selectedIds.length))
        inputs[uid] = formatPercent(percent)
      }
    })
    setCustom({ method: next, inputs })
  }

  function setInput(userId: string, value: string) {
    setCustom((prev) => {
      if (!prev) return prev
      const inputs = { ...prev.inputs, [userId]: value }
      // Two people and percentages: the other side is implied, so keep the
      // pair in step.
      if (prev.method === 'percent' && selectedIds.length === 2) {
        const other = selectedIds.find((id) => id !== userId)
        const parsed = parseFloat(value)
        if (other && Number.isFinite(parsed)) {
          inputs[other] = formatPercent(Math.round((100 - parsed) * 100) / 100)
        }
      }
      return { ...prev, inputs }
    })
  }

  async function handleDelete() {
    if (!existing) return
    setDeleting(true)
    const { error: deleteError } = await supabase
      .from('expenses')
      .delete()
      .eq('id', existing.id)
    if (deleteError) {
      setError(deleteError.message)
      setDeleting(false)
      return
    }
    setDeleting(false)
    onDeleted(existing.id)
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!description.trim()) {
      setError('Add a description')
      return
    }
    if (!validAmount) {
      setError('Enter an amount greater than 0')
      return
    }
    if (!paidBy) {
      setError('Pick who paid')
      return
    }
    if (selectedIds.length === 0) {
      setError('Pick at least one person to split with')
      return
    }
    if (splitProblem) {
      setError(splitProblem)
      return
    }

    setSubmitting(true)
    setError(null)

    const trimmed = description.trim()
    const finalShares = sharesFor(totalCents)

    if (existing) {
      // --- Edit flow ---------------------------------------------------------
      // Not atomic; the operations are sequential. If anything fails mid-way,
      // the user can re-submit: UPDATE is idempotent, DELETE-with-no-rows is
      // a no-op, and INSERT will refill what's missing.
      const { error: updateError } = await supabase
        .from('expenses')
        .update({
          description: trimmed,
          amount: amountNumber,
          paid_by: paidBy,
          category_id: categoryId,
          spent_at: spentAt,
        })
        .eq('id', existing.id)
      if (updateError) {
        setError(updateError.message)
        setSubmitting(false)
        return
      }

      const { error: deleteError } = await supabase
        .from('expense_splits')
        .delete()
        .eq('expense_id', existing.id)
      if (deleteError) {
        setError(deleteError.message)
        setSubmitting(false)
        return
      }

      const { data: newSplits, error: insertSplitsError } = await supabase
        .from('expense_splits')
        .insert(
          selectedIds.map((userId, i) => ({
            expense_id: existing.id,
            user_id: userId,
            share_amount: finalShares[i],
          })),
        )
        .select()
      if (insertSplitsError || !newSplits) {
        setError(insertSplitsError?.message ?? 'Could not save splits')
        setSubmitting(false)
        return
      }

      setSubmitting(false)
      onSaved({
        ...existing,
        description: trimmed,
        amount: amountNumber,
        paid_by: paidBy,
        category_id: categoryId,
        spent_at: spentAt,
        splits: newSplits,
      })
      return
    }

    // --- New flow ------------------------------------------------------------
    const { data: inserted, error: insertExpenseError } = await supabase
      .from('expenses')
      .insert({
        group_id: group.id,
        description: trimmed,
        amount: amountNumber,
        paid_by: paidBy,
        created_by: currentUserId,
        category_id: categoryId,
        spent_at: spentAt,
      })
      .select()
      .single()

    if (insertExpenseError || !inserted) {
      setError(insertExpenseError?.message ?? 'Could not add expense')
      setSubmitting(false)
      return
    }

    const { data: splits, error: splitsError } = await supabase
      .from('expense_splits')
      .insert(
        selectedIds.map((userId, i) => ({
          expense_id: inserted.id,
          user_id: userId,
          share_amount: finalShares[i],
        })),
      )
      .select()

    if (splitsError || !splits) {
      await supabase.from('expenses').delete().eq('id', inserted.id)
      setError(splitsError?.message ?? 'Could not save splits')
      setSubmitting(false)
      return
    }

    setSubmitting(false)
    onSaved({ ...inserted, splits })
  }

  return (
    <Sheet title={isEdit ? 'Edit expense' : 'New expense'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="exp-description"
            className="field-label"
          >
            Description
          </label>
          <input
            id="exp-description"
            type="text"
            autoFocus
            required
            maxLength={120}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Dinner, groceries, …"
            className="field"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="exp-amount"
              className="field-label"
            >
              Amount
            </label>
            <input
              id="exp-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="field font-mono tabular"
            />
          </div>
          <div>
            <label
              htmlFor="exp-date"
              className="field-label"
            >
              Date
            </label>
            <input
              id="exp-date"
              type="date"
              required
              value={spentAt}
              onChange={(e) => setSpentAt(e.target.value)}
              className="field"
            />
          </div>
        </div>

        <div>
          <span className="field-label">
            Category
          </span>
          {categories.length === 0 ? (
            <p className="text-xs text-muted">
              No categories yet — add one from the Categories tab.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {categories.map((c) => {
                const active = c.id === categoryId
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => pickCategory(c.id)}
                    aria-pressed={active}
                    style={
                      active
                        ? {
                            borderColor: c.color,
                            background: withAlpha(c.color, 0.08),
                          }
                        : undefined
                    }
                    className={`flex flex-col items-center gap-1.5 px-1 py-2.5 rounded-2xl border-[1.4px] text-[11.5px] font-semibold text-ink/80 transition ${
                      active
                        ? ''
                        : 'border-line-strong bg-card hover:border-black/25'
                    }`}
                  >
                    <CategoryDot color={c.color} icon={c.icon} size={32} />
                    <span className="w-full truncate text-center">{c.name}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="exp-paid-by"
            className="field-label"
          >
            Paid by
          </label>
          <select
            id="exp-paid-by"
            value={paidBy}
            onChange={(e) => setPaidBy(e.target.value)}
            className="field bg-card"
          >
            {members.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.display_name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="field-label">
            Split between
          </span>
          <div className="flex flex-wrap gap-2">
            {members.map((m) => {
              const active = splitBetween.has(m.user_id)
              return (
                <button
                  key={m.user_id}
                  type="button"
                  onClick={() => toggleSplit(m.user_id)}
                  className={`px-3 py-2 rounded-full text-sm border transition min-h-[36px] ${
                    active
                      ? 'bg-brand text-white border-brand'
                      : 'bg-card text-ink/80 border-line-strong hover:border-black/25'
                  }`}
                >
                  {m.display_name}
                </button>
              )
            })}
          </div>
        </div>

        {selectedIds.length > 0 && (
          <div className="card rounded-2xl p-3.5">
            <span className="block mb-2.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted">
              Split
            </span>

            {selectedIds.length > 1 && (
              <div
                role="radiogroup"
                aria-label="How to split"
                className="grid grid-cols-4 gap-1 p-1 mb-3 rounded-xl bg-black/[.05]"
              >
                {(
                  [
                    ['default', defaultWeights ? 'Default' : 'Equally'],
                    ['percent', 'Percent'],
                    ['exact', 'Amounts'],
                    ['shares', 'Shares'],
                  ] as const
                ).map(([key, label]) => {
                  const active = (custom?.method ?? 'default') === key
                  return (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => pickMethod(key)}
                      className={`min-h-[34px] rounded-lg text-[12.5px] font-semibold transition -outline-offset-1 ${
                        active
                          ? 'bg-card text-ink shadow-card'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            )}

            {!custom && category && (
              <div
                className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs mb-2.5"
                style={{
                  background: withAlpha(category.color, 0.07),
                  color: category.color,
                }}
              >
                <CategoryDot
                  color={category.color}
                  icon={category.icon}
                  size={22}
                  ghost
                />
                <span className="min-w-0">
                  Using <b className="font-bold">{category.name}</b> default —{' '}
                  {describeSplit(category, group, members)}
                </span>
              </div>
            )}

            {custom?.method === 'percent' && selectedIds.length === 2 ? (
              <SplitSlider
                leftName={
                  members.find((m) => m.user_id === selectedIds[0])
                    ?.display_name ?? ''
                }
                rightName={
                  members.find((m) => m.user_id === selectedIds[1])
                    ?.display_name ?? ''
                }
                value={parseFloat(custom.inputs[selectedIds[0]] ?? '50')}
                onChange={(v) => setInput(selectedIds[0], String(v))}
              />
            ) : null}

            <ul className="flex flex-col gap-2.5 mt-2.5">
              {selectedIds.map((uid, i) => {
                const name =
                  members.find((m) => m.user_id === uid)?.display_name ??
                  'Unknown'
                const share = shares[i] ?? 0
                // With two people the slider is the percentage input.
                const method =
                  custom?.method === 'percent' && selectedIds.length === 2
                    ? null
                    : (custom?.method ?? null)
                const inputClass =
                  // No native spinner: it would sit on top of the unit suffix.
                  'w-full py-1.5 rounded-lg border border-line-strong bg-app font-mono text-[12.5px] text-right focus:outline-none focus:border-brand [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'
                const affixClass =
                  'absolute font-mono text-[11px] text-muted pointer-events-none'
                return (
                  <li key={uid} className="flex items-center gap-2.5">
                    <span className="flex-1 min-w-0 text-[13.5px] font-semibold text-ink truncate">
                      {name}
                    </span>
                    {method === 'percent' ? (
                      <span className="relative flex items-center w-[74px]">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          inputMode="decimal"
                          aria-label={`${name} percentage`}
                          value={custom?.inputs[uid] ?? ''}
                          onChange={(e) => setInput(uid, e.target.value)}
                          className={`${inputClass} pl-2 pr-5`}
                        />
                        <span className={`${affixClass} right-2`}>%</span>
                      </span>
                    ) : method === 'shares' ? (
                      <span className="relative flex items-center w-[74px]">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          aria-label={`${name} shares`}
                          value={custom?.inputs[uid] ?? ''}
                          onChange={(e) => setInput(uid, e.target.value)}
                          className={`${inputClass} pl-2 pr-5`}
                        />
                        <span className={`${affixClass} right-2`}>×</span>
                      </span>
                    ) : method === 'exact' ? (
                      <span className="relative flex items-center w-[104px]">
                        <span className={`${affixClass} left-2.5`}>$</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          placeholder="0.00"
                          aria-label={`${name} amount`}
                          value={custom?.inputs[uid] ?? ''}
                          onChange={(e) => setInput(uid, e.target.value)}
                          className={`${inputClass} pl-5 pr-2.5`}
                        />
                      </span>
                    ) : (
                      <span className="w-12 text-right font-mono text-[12.5px] text-muted">
                        {formatPercent(
                          totalCents > 0
                            ? ((share * 100) / totalCents) * 100
                            : (entered?.[uid] ??
                                defaultWeights?.[uid] ??
                                evenWeight(selectedIds.length)),
                        )}
                        %
                      </span>
                    )}
                    {/* The typed amount is the share, so don't repeat it. */}
                    {method !== 'exact' && (
                      <span className="w-[70px] text-right font-mono tabular text-[13px] font-semibold text-ink">
                        {formatUSD(share)}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>

            {splitProblem && (
              <p className="mt-2.5 text-[11.5px] font-semibold text-accent-dark">
                {splitProblem}
              </p>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="alert-error"
          >
            {error}
          </div>
        )}

        <div className="flex gap-2.5">
          {isEdit && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting || submitting}
              aria-label="Delete expense"
              className="w-12 h-12 shrink-0 grid place-items-center rounded-full border border-accent/30 text-accent hover:bg-accent/10 disabled:opacity-50 transition"
            >
              <TrashIcon size={17} />
            </button>
          )}
          <button
            type="submit"
            disabled={submitting || deleting}
            className="btn btn-primary flex-1"
          >
            {submitting
              ? isEdit
                ? 'Saving…'
                : 'Adding…'
              : isEdit
                ? 'Save changes'
                : 'Add expense'}
          </button>
        </div>
      </form>
    </Sheet>
  )
}

/**
 * How to reopen an existing expense: null when its splits are exactly what
 * its category / group default would produce, otherwise the hand-entered
 * split that reproduces them (see `inferSplit`).
 */
function deriveCustom(
  existing: ExpenseWithSplits,
  group: Group,
  members: GroupMember[],
  categories: ExpenseCategory[],
): CustomSplit | null {
  const totalCents = Math.round(Number(existing.amount) * 100)
  if (totalCents <= 0) return null

  const splitByUser = new Map(
    existing.splits.map((s) => [s.user_id, Math.round(Number(s.share_amount) * 100)]),
  )
  const ids = members
    .map((m) => m.user_id)
    .filter((uid) => splitByUser.has(uid))
  if (ids.length === 0) return null

  const category = existing.category_id
    ? (categories.find((c) => c.id === existing.category_id) ?? null)
    : null
  const defaults = resolveDefaultWeights({
    category,
    group,
    members,
    userIds: ids,
  })
  const expected = distributeCents(totalCents, ids, defaults)
  const cents = ids.map((uid) => splitByUser.get(uid) ?? 0)
  const matches = cents.every((c, i) => c === Math.round(expected[i] * 100))
  if (matches) return null

  const { method, values } = inferSplit(totalCents, cents)
  return {
    method,
    inputs: Object.fromEntries(
      ids.map((uid, i) => [
        uid,
        method === 'exact'
          ? values[i].toFixed(2)
          : method === 'percent'
            ? formatPercent(values[i])
            : String(values[i]),
      ]),
    ),
  }
}
