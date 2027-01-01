import { describe, expect, it } from 'vitest'
import { matchesQuery } from './expenseSearch'

const pizza = {
  description: 'Pizza night at Café Roma',
  amount: 42.1,
  categoryName: 'Dining out',
  payerName: 'Riley Okafor',
}

describe('matchesQuery', () => {
  it('matches everything for an empty query', () => {
    expect(matchesQuery(pizza, '')).toBe(true)
    expect(matchesQuery(pizza, '   ')).toBe(true)
  })

  it('searches description, category and payer, ignoring case', () => {
    expect(matchesQuery(pizza, 'PIZZA')).toBe(true)
    expect(matchesQuery(pizza, 'dining')).toBe(true)
    expect(matchesQuery(pizza, 'okafor')).toBe(true)
    expect(matchesQuery(pizza, 'groceries')).toBe(false)
  })

  it('ignores accents in either direction', () => {
    expect(matchesQuery(pizza, 'cafe')).toBe(true)
    expect(matchesQuery({ ...pizza, description: 'Cafe' }, 'café')).toBe(true)
  })

  it('needs every word, in any order', () => {
    expect(matchesQuery(pizza, 'riley pizza')).toBe(true)
    expect(matchesQuery(pizza, 'riley sushi')).toBe(false)
  })

  it('matches amounts, with or without symbols', () => {
    expect(matchesQuery(pizza, '42')).toBe(true)
    expect(matchesQuery(pizza, '$42.10')).toBe(true)
    expect(matchesQuery(pizza, '42.1')).toBe(true)
    expect(matchesQuery(pizza, '4.2')).toBe(false)
    expect(matchesQuery({ ...pizza, amount: '1200.00' }, '1,200')).toBe(true)
  })

  it('mixes text and amounts', () => {
    expect(matchesQuery(pizza, 'pizza 42')).toBe(true)
    expect(matchesQuery(pizza, 'pizza 99')).toBe(false)
  })
})
