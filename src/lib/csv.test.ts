import { describe, expect, it } from 'vitest'
import { expensesToCsv, exportFilename, toCsv } from './csv'
import type { ExpenseCategory } from './database.types'
import type { ExpenseWithSplits } from '../pages/group/types'

describe('toCsv', () => {
  it('joins fields with commas and rows with CRLF', () => {
    expect(toCsv([['a', 'b'], ['c', 1]])).toBe('a,b\r\nc,1\r\n')
  })

  it('quotes commas, quotes and line breaks', () => {
    expect(toCsv([['Eggs, milk', 'the "good" one', 'two\nlines']])).toBe(
      '"Eggs, milk","the ""good"" one","two\nlines"\r\n',
    )
  })

  it('stops text from being run as a spreadsheet formula', () => {
    expect(toCsv([['=SUM(A1:A9)', '+1', '-2', '@x']])).toBe(
      "'=SUM(A1:A9),'+1,'-2,'@x\r\n",
    )
  })

  it('leaves real numbers alone, negative or not', () => {
    expect(toCsv([[-5, 12.5]])).toBe('-5,12.5\r\n')
  })
})

describe('expensesToCsv', () => {
  const nameById = { u1: 'Sam', u2: 'Riley' }
  const categoryMap = { c1: { id: 'c1', name: 'Groceries' } as ExpenseCategory }
  const expense = (over: Partial<ExpenseWithSplits>): ExpenseWithSplits => ({
    id: 'e1',
    group_id: 'g1',
    description: 'Costco',
    amount: 30,
    paid_by: 'u1',
    created_by: 'u1',
    created_at: '2026-03-04T12:00:00Z',
    category_id: 'c1',
    spent_at: '2026-03-04',
    splits: [
      { id: 's1', expense_id: 'e1', user_id: 'u1', share_amount: 20 },
      { id: 's2', expense_id: 'e1', user_id: 'u2', share_amount: 10 },
    ],
    ...over,
  })

  it('writes a header and one row per expense, oldest first', () => {
    const csv = expensesToCsv(
      [
        expense({}),
        expense({
          id: 'e0',
          description: 'Rent, March',
          amount: 1200.5,
          spent_at: '2026-03-01',
          category_id: null,
          paid_by: 'u2',
          splits: [{ id: 's3', expense_id: 'e0', user_id: 'u2', share_amount: 1200.5 }],
        }),
      ],
      nameById,
      categoryMap,
    )
    expect(csv.split('\r\n')).toEqual([
      'Date,Description,Category,Amount,Paid by,Sam share,Riley share',
      '2026-03-01,"Rent, March",,1200.50,Riley,0.00,1200.50',
      '2026-03-04,Costco,Groceries,30.00,Sam,20.00,10.00',
      '',
    ])
  })

  it('accounts for people who have left the group', () => {
    const csv = expensesToCsv(
      [
        expense({
          paid_by: 'gone',
          splits: [
            { id: 's1', expense_id: 'e1', user_id: 'u1', share_amount: 10 },
            { id: 's2', expense_id: 'e1', user_id: 'gone', share_amount: 20 },
          ],
        }),
      ],
      nameById,
      categoryMap,
    )
    expect(csv.split('\r\n').slice(0, 2)).toEqual([
      'Date,Description,Category,Amount,Paid by,Sam share,Riley share,Former members share',
      '2026-03-04,Costco,Groceries,30.00,Former member,10.00,0.00,20.00',
    ])
  })
})

describe('exportFilename', () => {
  it('slugs the group name and includes the period', () => {
    expect(exportFilename('Maple Street House', '2026-01-01', '2026-12-31')).toBe(
      'nickl-maple-street-house-2026-01-01_2026-12-31.csv',
    )
    expect(exportFilename('Sam & Riley', null, null)).toBe('nickl-sam-riley-all-time.csv')
    expect(exportFilename('Café ☕', '2026-01-01', null)).toBe(
      'nickl-cafe-from-2026-01-01.csv',
    )
    expect(exportFilename('🎿', null, '2026-02-01')).toBe('nickl-group-to-2026-02-01.csv')
  })
})
