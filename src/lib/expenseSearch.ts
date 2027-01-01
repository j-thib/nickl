// Free-text search over expenses.

/** Lower-cases and strips accents, so "cafe" finds "Café". */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

export type Searchable = {
  description: string
  amount: number | string
  /** Display names, resolved by the caller. */
  categoryName: string
  payerName: string
}

/**
 * True when every word of `query` appears somewhere in the expense: its
 * description, category, who paid, or its amount. Words can be in any order
 * ("riley pizza"). A word that looks like money ("42", "$42.10", "1,200")
 * is matched against the amount written with two decimals, so "42" finds
 * $42.10 and $142.00 but not $4.20.
 */
export function matchesQuery(expense: Searchable, query: string): boolean {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true

  const text = normalize(
    `${expense.description} ${expense.categoryName} ${expense.payerName}`,
  )
  const amount = Number(expense.amount).toFixed(2)

  return words.every((word) => {
    if (text.includes(word)) return true
    const numeric = word.replace(/[$,]/g, '')
    return /^\d*\.?\d+$/.test(numeric) && amount.includes(numeric)
  })
}
