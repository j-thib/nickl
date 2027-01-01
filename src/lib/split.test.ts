import { describe, expect, it } from 'vitest'
import {
  describeSplit,
  distributeByShares,
  distributeCents,
  inferSplit,
  normalizeWeights,
  resolveDefaultWeights,
} from './split'
import type { ExpenseCategory, Group, GroupMember } from './database.types'

const group = (split_mode: 'equal' | 'percentage'): Group => ({
  id: 'g1',
  name: 'Apartment 3B',
  invite_code: 'J7K9P2',
  created_by: 'u1',
  created_at: '2026-01-01T00:00:00Z',
  split_mode,
})

const member = (
  user_id: string,
  display_name: string,
  split_percentage: number | null = null,
): GroupMember => ({
  id: `m-${user_id}`,
  group_id: 'g1',
  user_id,
  display_name,
  is_placeholder: false,
  joined_at: '2026-01-01T00:00:00Z',
  split_percentage,
})

const category = (
  split_mode: 'group' | 'custom',
  split_weights: Record<string, number> | null = null,
): ExpenseCategory => ({
  id: 'c1',
  group_id: 'g1',
  name: 'Rent',
  color: '#5D6B9E',
  icon: 'home',
  split_mode,
  split_weights,
  sort_order: 0,
  created_at: '2026-01-01T00:00:00Z',
})

describe('distributeCents', () => {
  it('splits evenly, handing leftover cents to the first people', () => {
    expect(distributeCents(1000, ['a', 'b', 'c'])).toEqual([3.34, 3.33, 3.33])
  })

  it('splits by weight and still sums to the total', () => {
    const shares = distributeCents(10000, ['a', 'b', 'c'], {
      a: 40,
      b: 35,
      c: 25,
    })
    expect(shares).toEqual([40, 35, 25])
  })

  it('gives the odd cent to the largest fractional remainder', () => {
    const shares = distributeCents(1001, ['a', 'b'], { a: 33.33, b: 66.67 })
    expect(shares[0] + shares[1]).toBeCloseTo(10.01, 10)
  })

  it('returns nothing for nobody', () => {
    expect(distributeCents(500, [])).toEqual([])
  })
})

describe('normalizeWeights', () => {
  it('rescales a subset back to 100', () => {
    const out = normalizeWeights({ a: 40, b: 35, c: 25 }, ['a', 'b'])
    expect(out?.a).toBeCloseTo((40 / 75) * 100, 10)
    expect((out?.a ?? 0) + (out?.b ?? 0)).toBeCloseTo(100, 10)
  })

  it('is undefined when the subset carries no weight', () => {
    expect(normalizeWeights({ a: 0, b: 0 }, ['a', 'b'])).toBeUndefined()
  })
})

describe('resolveDefaultWeights', () => {
  const members = [member('u1', 'You'), member('u2', 'Sam'), member('u3', 'Ana')]

  it('prefers the category split over the group default', () => {
    const weights = resolveDefaultWeights({
      category: category('custom', { u1: 50, u2: 30, u3: 20 }),
      group: group('equal'),
      members,
      userIds: ['u1', 'u2', 'u3'],
    })
    expect(weights).toEqual({ u1: 50, u2: 30, u3: 20 })
  })

  it('falls back to the group percentage for a 2-person group', () => {
    const twoMembers = [member('u1', 'You', 60), member('u2', 'Sam', 40)]
    const weights = resolveDefaultWeights({
      category: category('group'),
      group: group('percentage'),
      members: twoMembers,
      userIds: ['u1', 'u2'],
    })
    expect(weights).toEqual({ u1: 60, u2: 40 })
  })

  it('falls back to an even split when nothing is configured', () => {
    expect(
      resolveDefaultWeights({
        category: category('group'),
        group: group('equal'),
        members,
        userIds: ['u1', 'u2', 'u3'],
      }),
    ).toBeUndefined()
  })

  it('renormalizes when only some of the category members are involved', () => {
    const weights = resolveDefaultWeights({
      category: category('custom', { u1: 40, u2: 35, u3: 25 }),
      group: group('equal'),
      members,
      userIds: ['u1', 'u2'],
    })
    expect((weights?.u1 ?? 0) + (weights?.u2 ?? 0)).toBeCloseTo(100, 10)
    expect(weights?.u1).toBeCloseTo((40 / 75) * 100, 10)
  })

  it('is undefined for a single person', () => {
    expect(
      resolveDefaultWeights({
        category: category('custom', { u1: 40, u2: 60 }),
        group: group('equal'),
        members,
        userIds: ['u1'],
      }),
    ).toBeUndefined()
  })
})

describe('describeSplit', () => {
  const members = [member('u1', 'You'), member('u2', 'Sam'), member('u3', 'Ana')]

  it('lists custom percentages', () => {
    expect(
      describeSplit(
        category('custom', { u1: 40, u2: 35, u3: 25 }),
        group('equal'),
        members,
      ),
    ).toBe('40 / 35 / 25%')
  })

  it('names the group default for percentage groups', () => {
    const twoMembers = [member('u1', 'You', 60), member('u2', 'Sam', 40)]
    expect(
      describeSplit(category('group'), group('percentage'), twoMembers),
    ).toBe('Group default (60 / 40%)')
  })

  it('says equal otherwise', () => {
    expect(describeSplit(category('group'), group('equal'), members)).toBe(
      'Split equally',
    )
  })
})

describe('distributeByShares', () => {
  const ids = ['a', 'b', 'c']

  it('splits in proportion to the parts', () => {
    expect(distributeByShares(10000, ids, { a: 2, b: 1, c: 1 })).toEqual([50, 25, 25])
  })

  it('always adds up to the total', () => {
    const shares = distributeByShares(1000, ['a', 'b'], { a: 1, b: 2 })
    expect(shares).toEqual([3.33, 6.67])
    const odd = distributeByShares(100, ids, { a: 1, b: 1, c: 1 })
    expect(odd).toEqual([0.34, 0.33, 0.33])
    expect(Math.round(odd.reduce((s, x) => s + x, 0) * 100)).toBe(100)
  })

  it('accepts fractional parts and gives nothing for zero parts', () => {
    expect(distributeByShares(9000, ids, { a: 1.5, b: 1.5, c: 0 })).toEqual([45, 45, 0])
  })

  it('treats missing or negative parts as zero', () => {
    expect(distributeByShares(1000, ids, { a: 1, b: -3 })).toEqual([10, 0, 0])
  })

  it('gives everyone nothing when there are no shares', () => {
    expect(distributeByShares(1000, ids, {})).toEqual([0, 0, 0])
  })
})

describe('inferSplit', () => {
  it('prefers tidy percentages', () => {
    expect(inferSplit(10000, [6000, 4000])).toEqual({ method: 'percent', values: [60, 40] })
    expect(inferSplit(10000, [5000, 2500, 2500])).toEqual({
      method: 'percent',
      values: [50, 25, 25],
    })
  })

  it('falls back to a whole-number ratio when percentages would drift', () => {
    // 33.3% / 66.7% of $10.00 gives 3.33 / 6.67 either way, so percent wins…
    expect(inferSplit(1000, [333, 667]).method).toBe('percent')
    // …but on $100.00 it would give 33.30 / 66.70, so only 1 : 2 reproduces it.
    expect(inferSplit(10000, [3333, 6667])).toEqual({ method: 'shares', values: [1, 2] })
  })

  it('keeps the literal amounts when nothing simpler reproduces them', () => {
    expect(inferSplit(10000, [1234, 8766])).toEqual({
      method: 'exact',
      values: [12.34, 87.66],
    })
  })

  it('whatever it picks reproduces the original amounts exactly', () => {
    const cases: [number, number[]][] = [
      [10000, [3334, 3333, 3333]],
      [2599, [1300, 1299]],
      [7, [3, 2, 2]],
      [123456, [100000, 20000, 3456]],
      [5000, [5000, 0]],
    ]
    for (const [total, cents] of cases) {
      const { method, values } = inferSplit(total, cents)
      const ids = cents.map((_, i) => String(i))
      const weights = Object.fromEntries(ids.map((id, i) => [id, values[i]]))
      const dollars =
        method === 'exact'
          ? values
          : method === 'shares'
            ? distributeByShares(total, ids, weights)
            : distributeCents(total, ids, weights)
      expect(dollars.map((d) => Math.round(d * 100))).toEqual(cents)
    }
  })

  it('does not choke on an empty or zero total', () => {
    expect(inferSplit(0, [0, 0]).method).toBe('exact')
  })
})
