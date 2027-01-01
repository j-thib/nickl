// How an expense's total is divided between people.
//
// Two layers of defaults, most specific first:
//   1. the expense's category, when it carries `split_mode = 'custom'`
//   2. the group's own default (`split_mode = 'percentage'` on a 2-person
//      group, otherwise an even split)
// Either can be overridden per expense in the expense sheet.

import type { ExpenseCategory, Group, GroupMember } from './database.types'
import { formatPercent } from './money'

export type Weights = Record<string, number>

/**
 * The ways one expense can be divided by hand, on top of following the
 * category / group default:
 *   percent — each person's percentage of the total
 *   exact   — each person's dollar amount, typed in
 *   shares  — relative parts, e.g. 2 : 1 : 1
 */
export type SplitMethod = 'percent' | 'exact' | 'shares'

/**
 * Turns ideal (fractional) cent amounts into whole cents that add up to
 * `amountCents`: floor each one, then hand the leftover cents to the largest
 * fractional remainders, earliest person first on a tie.
 */
function largestRemainder(amountCents: number, ideals: number[]): number[] {
  const floors = ideals.map((x) => Math.floor(x))
  const fractions = ideals.map((x, i) => x - floors[i])
  const allocated = floors.reduce((s, c) => s + c, 0)
  const remainder = amountCents - allocated

  const indices = ideals
    .map((_, i) => i)
    .sort((a, b) => fractions[b] - fractions[a] || a - b)

  const result = [...floors]
  for (let i = 0; i < remainder; i++) {
    result[indices[i]] += 1
  }
  return result.map((c) => c / 100)
}

/**
 * Splits `amountCents` into per-person dollar amounts, returned in the same
 * order as `userIds`. Without weights, splits evenly (the first
 * `amountCents mod n` people get +1 cent). With weights (user_id ->
 * percentage, summing to ~100), floors each ideal share and hands the
 * unallocated cents to the users with the largest fractional remainders.
 */
export function distributeCents(
  amountCents: number,
  userIds: string[],
  weights?: Weights,
): number[] {
  const n = userIds.length
  if (n === 0) return []

  if (!weights) {
    const base = Math.floor(amountCents / n)
    const extras = amountCents - base * n
    return userIds.map((_, i) => (i < extras ? base + 1 : base) / 100)
  }

  return largestRemainder(
    amountCents,
    userIds.map((uid) => (amountCents * (weights[uid] ?? 0)) / 100),
  )
}

/**
 * Splits `amountCents` in proportion to each person's number of shares
 * (user_id -> parts, e.g. 2 : 1 : 1), in the same order as `userIds`. Unlike
 * percentages the parts don't have to add up to anything. Everyone gets
 * nothing when there are no shares at all; callers treat that as invalid.
 */
export function distributeByShares(
  amountCents: number,
  userIds: string[],
  shares: Weights,
): number[] {
  const part = (uid: string) => Math.max(0, shares[uid] ?? 0)
  const total = userIds.reduce((s, uid) => s + part(uid), 0)
  if (total <= 0) return userIds.map(() => 0)
  return largestRemainder(
    amountCents,
    userIds.map((uid) => (amountCents * part(uid)) / total),
  )
}

/**
 * Works out how a saved split was most plausibly entered, so editing an
 * expense reopens it in a form that reproduces its amounts to the cent. Only
 * the resulting amounts are stored, not the method, so this is a best guess
 * in order of preference:
 *   1. percentages with at most one decimal place (60 / 40, 33.3 / 33.3 / 33.4)
 *   2. a small whole-number ratio (1 : 2)
 *   3. otherwise the literal amounts
 * `cents` is each person's share; `values` come back in the same order.
 */
export function inferSplit(
  totalCents: number,
  cents: number[],
): { method: SplitMethod; values: number[] } {
  const ids = cents.map((_, i) => String(i))
  const keyed = (values: number[]): Weights =>
    Object.fromEntries(ids.map((id, i) => [id, values[i]]))
  const reproduces = (dollars: number[]) =>
    dollars.every((d, i) => Math.round(d * 100) === cents[i])
  const exact = { method: 'exact' as const, values: cents.map((c) => c / 100) }

  if (totalCents <= 0 || cents.some((c) => c < 0)) return exact

  const percents = cents.map((c) => Math.round((c / totalCents) * 1000) / 10)
  const percentSum = percents.reduce((s, x) => s + x, 0)
  if (
    Math.abs(percentSum - 100) < 0.05 &&
    reproduces(distributeCents(totalCents, ids, keyed(percents)))
  ) {
    return { method: 'percent', values: percents }
  }

  const smallest = Math.min(...cents.filter((c) => c > 0))
  for (let unit = 1; unit <= 12; unit++) {
    const shares = cents.map((c) => Math.round((c * unit) / smallest))
    if (Math.max(...shares) > 24) break
    if (reproduces(distributeByShares(totalCents, ids, keyed(shares)))) {
      return { method: 'shares', values: shares }
    }
  }

  return exact
}

/**
 * Rescale the weights for `userIds` so they sum to 100. Used when only some of
 * the people a category's weights cover are on a given expense — e.g. a 40 /
 * 35 / 25 category split across just the first two becomes 53.3 / 46.7.
 * Returns undefined when there's nothing to normalize (all zero / missing),
 * which callers read as "split evenly".
 */
export function normalizeWeights(
  weights: Weights,
  userIds: string[],
): Weights | undefined {
  const sum = userIds.reduce((s, uid) => s + (weights[uid] ?? 0), 0)
  if (sum <= 0) return undefined
  const out: Weights = {}
  for (const uid of userIds) out[uid] = ((weights[uid] ?? 0) / sum) * 100
  return out
}

/**
 * The weights a new expense should start from, given its category and the
 * people it's split between. Undefined means an even split.
 */
export function resolveDefaultWeights({
  category,
  group,
  members,
  userIds,
}: {
  category: ExpenseCategory | null | undefined
  group: Group
  members: GroupMember[]
  userIds: string[]
}): Weights | undefined {
  if (userIds.length < 2) return undefined

  if (category?.split_mode === 'custom' && category.split_weights) {
    const normalized = normalizeWeights(category.split_weights, userIds)
    if (normalized) return normalized
  }

  // Group-level percentage split only exists for 2-person groups.
  if (group.split_mode === 'percentage' && userIds.length === 2) {
    const byUser = new Map(members.map((m) => [m.user_id, m]))
    const weights: Weights = {}
    for (const uid of userIds) {
      const pct = byUser.get(uid)?.split_percentage
      if (pct == null) return undefined
      weights[uid] = Number(pct)
    }
    return normalizeWeights(weights, userIds)
  }

  return undefined
}

/** Even-split percentage for `n` people, e.g. 3 -> 33.333… */
export function evenWeight(n: number): number {
  return n > 0 ? 100 / n : 0
}

/**
 * Human label for a category's default split — "Split equally",
 * "Group default (60 / 40)", or "50 / 30 / 20".
 */
export function describeSplit(
  category: ExpenseCategory,
  group: Group,
  members: GroupMember[],
): string {
  if (category.split_mode === 'custom' && category.split_weights) {
    const weights = category.split_weights
    const parts = members.map((m) => formatPercent(weights[m.user_id] ?? 0))
    return parts.length > 0 ? parts.join(' / ') + '%' : 'Custom split'
  }
  if (group.split_mode === 'percentage' && members.length === 2) {
    const parts = members.map((m) => formatPercent(Number(m.split_percentage ?? 50)))
    return `Group default (${parts.join(' / ')}%)`
  }
  return 'Split equally'
}
