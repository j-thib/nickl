import { describe, expect, it } from 'vitest'
import { canRestore, describeActivity, expenseChanges } from './activity'
import type { ActivityEntry } from './activity'
import type { ExpenseCategory } from './database.types'
import type { ExpenseWithSplits } from '../pages/group/types'

const nameById = { u1: 'Sam', u2: 'Riley', u3: 'Alex' }
const category = (id: string, name: string) =>
  ({ id, name }) as ExpenseCategory
const categoryMap = { c1: category('c1', 'Groceries'), c2: category('c2', 'Rent') }

function expense(over: Partial<ExpenseWithSplits> = {}): ExpenseWithSplits {
  return {
    id: 'e1',
    group_id: 'g1',
    description: 'Thai takeout',
    amount: 30,
    paid_by: 'u1',
    created_by: 'u1',
    created_at: '2026-03-04T12:00:00Z',
    category_id: 'c1',
    spent_at: '2026-03-04',
    splits: [
      { id: 's1', expense_id: 'e1', user_id: 'u1', share_amount: 15 },
      { id: 's2', expense_id: 'e1', user_id: 'u2', share_amount: 15 },
    ],
    ...over,
  }
}

function entry(over: Partial<ActivityEntry>): ActivityEntry {
  return {
    id: 'a1',
    group_id: 'g1',
    actor_id: 'u2',
    action: 'expense_added',
    entity_id: 'e1',
    details: { description: 'Thai takeout', amount: 30 },
    created_at: '2026-03-04T12:00:00Z',
    ...over,
  }
}

describe('expenseChanges', () => {
  const lookups = { nameById, categoryMap }

  it('is empty when nothing changed', () => {
    expect(expenseChanges(expense(), expense(), lookups)).toEqual([])
  })

  it('ignores split order and number formatting', () => {
    const after = expense({
      amount: '30.00' as unknown as number,
      splits: [...expense().splits].reverse(),
    })
    expect(expenseChanges(expense(), after, lookups)).toEqual([])
  })

  it('reports each edited field in readable form', () => {
    const after = expense({
      description: 'Thai dinner',
      amount: 42.5,
      spent_at: '2026-03-05',
      category_id: null,
      paid_by: 'u2',
    })
    expect(expenseChanges(expense(), after, lookups)).toEqual([
      { label: 'Description', from: 'Thai takeout', to: 'Thai dinner' },
      { label: 'Amount', from: '$30.00', to: '$42.50' },
      { label: 'Date', from: 'Mar 4, 2026', to: 'Mar 5, 2026' },
      { label: 'Category', from: 'Groceries', to: 'Uncategorized' },
      { label: 'Paid by', from: 'Sam', to: 'Riley' },
    ])
  })

  it('reports a change in who owes what', () => {
    const after = expense({
      splits: [
        { id: 's3', expense_id: 'e1', user_id: 'u1', share_amount: 10 },
        { id: 's4', expense_id: 'e1', user_id: 'u2', share_amount: 10 },
        { id: 's5', expense_id: 'e1', user_id: 'u3', share_amount: 10 },
      ],
    })
    expect(expenseChanges(expense(), after, lookups)).toEqual([
      {
        label: 'Split',
        from: 'Sam $15.00, Riley $15.00',
        to: 'Sam $10.00, Riley $10.00, Alex $10.00',
      },
    ])
  })
})

describe('describeActivity', () => {
  it('names the actor, or says "You"', () => {
    expect(describeActivity(entry({}), nameById, 'u1')).toEqual({
      actor: 'Riley',
      verb: 'added',
      subject: 'Thai takeout',
    })
    expect(describeActivity(entry({}), nameById, 'u2').actor).toBe('You')
  })

  it('copes with people who have left the group', () => {
    expect(describeActivity(entry({ actor_id: 'gone' }), nameById, 'u1').actor).toBe(
      'A former member',
    )
  })

  it('describes payments by who paid whom', () => {
    const e = entry({
      action: 'payment_deleted',
      details: { from_name: 'Riley', to_name: 'Sam', amount: 80 },
    })
    expect(describeActivity(e, nameById, 'u1')).toEqual({
      actor: 'Riley',
      verb: 'deleted',
      subject: 'a payment from Riley to Sam',
    })
  })

  it('describes people being added by name and taking their place', () => {
    const added = entry({ action: 'member_added', details: { name: 'Alex' } })
    expect(describeActivity(added, nameById, 'u1')).toEqual({
      actor: 'Riley',
      verb: 'added',
      subject: 'Alex to the group',
    })
    const claimed = entry({
      action: 'member_claimed',
      actor_id: 'u3',
      details: { name: 'Alex' },
    })
    expect(describeActivity(claimed, nameById, 'u1')).toEqual({
      actor: 'Alex',
      verb: 'joined as',
      subject: 'Alex',
    })
  })

  it('falls back for actions it does not know', () => {
    expect(describeActivity(entry({ action: 'something_new' }), nameById, 'u1').verb).toBe(
      'changed',
    )
  })
})

describe('canRestore', () => {
  const deleted = entry({
    action: 'expense_deleted',
    details: { description: 'Thai takeout', expense: expense() },
  })

  it('lets the creator restore a deleted row', () => {
    expect(canRestore(deleted, 'u1', new Set())).toBe(true)
  })

  it('refuses for anyone else, since they could not recreate it', () => {
    expect(canRestore(deleted, 'u2', new Set())).toBe(false)
  })

  it('refuses once the row exists again', () => {
    expect(canRestore(deleted, 'u1', new Set(['e1']))).toBe(false)
  })

  it('refuses for entries that are not deletions', () => {
    expect(canRestore(entry({}), 'u1', new Set())).toBe(false)
  })
})
