// The group activity log: who added, changed or removed what.
//
// Entries are written by the client right after each change succeeds (see
// GroupDetailPage). Everything an entry needs in order to be read later is
// copied into `details` as plain text at that moment — names, category names,
// formatted amounts — so the history still makes sense after a member leaves
// or a category is renamed.

import { MONTH_ABBR } from './dates'
import { formatUSD } from './money'
import type { ExpenseCategory, Payment } from './database.types'
import type { ExpenseWithSplits } from '../pages/group/types'

export type ActivityAction =
  | 'expense_added'
  | 'expense_edited'
  | 'expense_deleted'
  | 'expense_restored'
  | 'payment_recorded'
  | 'payment_deleted'
  | 'payment_restored'
  | 'member_added'
  | 'member_removed'
  | 'member_claimed'

/** One edited field, already formatted for display. */
export type Change = { label: string; from: string; to: string }

export type ActivityDetails = {
  /** Expense description. */
  description?: string
  amount?: number
  /** Payments: display names of the two people, as they were at the time. */
  from_name?: string
  to_name?: string
  /** Member entries: the name of the person without an account. */
  name?: string
  /** Edits: what changed. */
  changes?: Change[]
  /** Deletions: the removed row, so it can be put back. */
  expense?: ExpenseWithSplits
  payment?: Payment
}

export type ActivityEntry = {
  id: string
  group_id: string
  actor_id: string
  /** Typed loosely: a newer client may have written actions this one doesn't know. */
  action: ActivityAction | (string & {})
  entity_id: string | null
  details: ActivityDetails
  created_at: string
}

type Lookups = {
  nameById: Record<string, string>
  categoryMap: Record<string, ExpenseCategory>
}

/** `2026-03-04` -> `Mar 4, 2026` */
function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return `${MONTH_ABBR[m - 1]} ${d}, ${y}`
}

function describeSplits(
  expense: ExpenseWithSplits,
  nameById: Record<string, string>,
): string {
  // Member order, so the same split always reads the same way.
  const order = Object.keys(nameById)
  return [...expense.splits]
    .sort((a, b) => order.indexOf(a.user_id) - order.indexOf(b.user_id))
    .map(
      (s) =>
        `${nameById[s.user_id] ?? 'Unknown'} ${formatUSD(Number(s.share_amount))}`,
    )
    .join(', ')
}

/**
 * What differs between two versions of an expense, as display-ready lines.
 * Empty when nothing a person would care about changed.
 */
export function expenseChanges(
  before: ExpenseWithSplits,
  after: ExpenseWithSplits,
  { nameById, categoryMap }: Lookups,
): Change[] {
  const changes: Change[] = []
  const categoryName = (id: string | null) =>
    id ? (categoryMap[id]?.name ?? 'Unknown') : 'Uncategorized'
  const personName = (id: string) => nameById[id] ?? 'Unknown'

  if (before.description !== after.description) {
    changes.push({
      label: 'Description',
      from: before.description,
      to: after.description,
    })
  }
  if (cents(before.amount) !== cents(after.amount)) {
    changes.push({
      label: 'Amount',
      from: formatUSD(Number(before.amount)),
      to: formatUSD(Number(after.amount)),
    })
  }
  if (before.spent_at !== after.spent_at) {
    changes.push({
      label: 'Date',
      from: formatDate(before.spent_at),
      to: formatDate(after.spent_at),
    })
  }
  if (before.category_id !== after.category_id) {
    changes.push({
      label: 'Category',
      from: categoryName(before.category_id),
      to: categoryName(after.category_id),
    })
  }
  if (before.paid_by !== after.paid_by) {
    changes.push({
      label: 'Paid by',
      from: personName(before.paid_by),
      to: personName(after.paid_by),
    })
  }
  if (splitKey(before) !== splitKey(after)) {
    changes.push({
      label: 'Split',
      from: describeSplits(before, nameById),
      to: describeSplits(after, nameById),
    })
  }
  return changes
}

function cents(amount: number | string): number {
  return Math.round(Number(amount) * 100)
}

/** Order-independent fingerprint of who owes how much. */
function splitKey(expense: ExpenseWithSplits): string {
  return expense.splits
    .map((s) => `${s.user_id}:${cents(s.share_amount)}`)
    .sort()
    .join('|')
}

const VERBS: Record<ActivityAction, string> = {
  expense_added: 'added',
  expense_edited: 'edited',
  expense_deleted: 'deleted',
  expense_restored: 'restored',
  payment_recorded: 'recorded',
  payment_deleted: 'deleted',
  payment_restored: 'restored',
  member_added: 'added',
  member_removed: 'removed',
  member_claimed: 'joined as',
}

/**
 * An entry as three pieces of a sentence — "Riley" "deleted" "Thai takeout" —
 * so the view can weight them differently.
 */
export function describeActivity(
  entry: ActivityEntry,
  nameById: Record<string, string>,
  currentUserId: string | undefined,
): { actor: string; verb: string; subject: string } {
  const actor =
    entry.actor_id === currentUserId
      ? 'You'
      : (nameById[entry.actor_id] ?? 'A former member')
  const verb = VERBS[entry.action as ActivityAction] ?? 'changed'
  const d = entry.details

  if (entry.action.startsWith('payment_')) {
    const who =
      d.from_name && d.to_name ? ` from ${d.from_name} to ${d.to_name}` : ''
    return { actor, verb, subject: `a payment${who}` }
  }
  if (entry.action.startsWith('member_')) {
    const name = d.name ?? 'someone'
    return {
      actor,
      verb,
      subject:
        entry.action === 'member_added'
          ? `${name} to the group`
          : entry.action === 'member_removed'
            ? `${name} from the group`
            : name,
    }
  }
  return { actor, verb, subject: d.description ?? 'an expense' }
}

/** True for entries whose removed row can still be put back by this person. */
export function canRestore(
  entry: ActivityEntry,
  currentUserId: string | undefined,
  existingIds: Set<string>,
): boolean {
  const row =
    entry.action === 'expense_deleted'
      ? entry.details.expense
      : entry.action === 'payment_deleted'
        ? entry.details.payment
        : undefined
  if (!row || !currentUserId) return false
  // Inserts are only allowed as yourself, so only the person who created the
  // row can recreate it. And there's nothing to restore if it's back already.
  return row.created_by === currentUserId && !existingIds.has(row.id)
}
