// CSV export of expenses, for spreadsheets.

import type { ExpenseCategory } from './database.types'
import type { ExpenseWithSplits } from '../pages/group/types'

type Cell = string | number

/**
 * One CSV field. Quoted when it contains a comma, quote or line break
 * (RFC 4180). Text that a spreadsheet would run as a formula — anything
 * starting with = + - or @ — gets a leading apostrophe so it stays text;
 * an expense description is typed by other people, so it isn't trusted.
 */
function field(value: Cell): string {
  if (typeof value === 'number') return String(value)
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(rows: Cell[][]): string {
  return rows.map((row) => row.map(field).join(',')).join('\r\n') + '\r\n'
}

/**
 * Expenses as CSV: one row each, oldest first, with a column per person
 * showing their share. People who have left the group but still appear on
 * an expense are added up under "Former members", so every row's shares
 * account for its full amount.
 */
export function expensesToCsv(
  expenses: ExpenseWithSplits[],
  nameById: Record<string, string>,
  categoryMap: Record<string, ExpenseCategory>,
): string {
  const memberIds = Object.keys(nameById)
  const known = new Set(memberIds)
  const hasFormer = expenses.some((e) =>
    e.splits.some((s) => !known.has(s.user_id)),
  )

  const header: Cell[] = [
    'Date',
    'Description',
    'Category',
    'Amount',
    'Paid by',
    ...memberIds.map((id) => `${nameById[id]} share`),
    ...(hasFormer ? ['Former members share'] : []),
  ]

  const rows = [...expenses]
    .sort(
      (a, b) =>
        a.spent_at.localeCompare(b.spent_at) ||
        a.created_at.localeCompare(b.created_at),
    )
    .map((e): Cell[] => {
      const shareOf = (id: string) =>
        e.splits
          .filter((s) => s.user_id === id)
          .reduce((sum, s) => sum + Number(s.share_amount), 0)
      const former = e.splits
        .filter((s) => !known.has(s.user_id))
        .reduce((sum, s) => sum + Number(s.share_amount), 0)
      return [
        e.spent_at,
        e.description,
        e.category_id ? (categoryMap[e.category_id]?.name ?? '') : '',
        money(Number(e.amount)),
        nameById[e.paid_by] ?? 'Former member',
        ...memberIds.map((id) => money(shareOf(id))),
        ...(hasFormer ? [money(former)] : []),
      ]
    })

  return toCsv([header, ...rows])
}

/** Two decimals, as a string so "12.50" doesn't become 12.5. */
function money(dollars: number): string {
  return dollars.toFixed(2)
}

/** `Maple Street House` + range -> `nickl-maple-street-house-2026-01-01_2026-12-31.csv` */
export function exportFilename(
  groupName: string,
  from: string | null,
  to: string | null,
): string {
  const slug =
    groupName
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'group'
  const period = from && to ? `${from}_${to}` : from ? `from-${from}` : to ? `to-${to}` : 'all-time'
  return `nickl-${slug}-${period}.csv`
}

/** Hands a CSV to the browser as a file download. */
export function downloadCsv(filename: string, csv: string): void {
  // The BOM is what makes Excel read the file as UTF-8.
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
