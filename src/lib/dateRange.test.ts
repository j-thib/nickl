import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  daysBetween,
  inRange,
  matchPreset,
  monthRangeOf,
  presetRange,
  rangeLabel,
  rangeSpan,
  shiftRange,
  singleMonth,
} from './dateRange'

const TODAY = '2026-07-14'

describe('ISO date arithmetic', () => {
  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
  })

  it('adds months, clamping to the shorter month', () => {
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28')
    expect(addMonths('2026-01-15', 12)).toBe('2027-01-15')
    expect(addMonths('2028-02-29', -12)).toBe('2027-02-28')
  })

  it('counts days between dates', () => {
    expect(daysBetween('2026-07-01', '2026-07-31')).toBe(30)
    expect(daysBetween('2026-07-14', '2026-07-14')).toBe(0)
    // Across a DST change, where naive millisecond maths is an hour out.
    expect(daysBetween('2026-03-01', '2026-03-31')).toBe(30)
  })
})

describe('presets', () => {
  it('resolve against today', () => {
    expect(presetRange('this-month', TODAY)).toEqual({
      from: '2026-07-01',
      to: '2026-07-31',
    })
    expect(presetRange('last-month', TODAY)).toEqual({
      from: '2026-06-01',
      to: '2026-06-30',
    })
    expect(presetRange('last-30-days', TODAY)).toEqual({
      from: '2026-06-15',
      to: '2026-07-14',
    })
    expect(presetRange('last-3-months', TODAY)).toEqual({
      from: '2026-04-15',
      to: '2026-07-14',
    })
    expect(presetRange('year-to-date', TODAY)).toEqual({
      from: '2026-01-01',
      to: '2026-07-14',
    })
    expect(presetRange('last-year', TODAY)).toEqual({
      from: '2025-01-01',
      to: '2025-12-31',
    })
    expect(presetRange('all-time', TODAY)).toEqual({ from: null, to: null })
  })

  it('cross the year boundary in January', () => {
    expect(presetRange('last-month', '2027-01-01')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    })
    expect(presetRange('year-to-date', '2027-01-01')).toEqual({
      from: '2027-01-01',
      to: '2027-01-01',
    })
  })

  it('are recognised from their bounds', () => {
    expect(matchPreset(presetRange('year-to-date', TODAY), TODAY)).toBe(
      'year-to-date',
    )
    expect(matchPreset(monthRangeOf('2026-07'), TODAY)).toBe('this-month')
    expect(matchPreset(monthRangeOf('2026-03'), TODAY)).toBeNull()
  })
})

describe('inRange', () => {
  it('includes both bounds', () => {
    const range = { from: '2026-07-01', to: '2026-07-31' }
    expect(inRange('2026-07-01', range)).toBe(true)
    expect(inRange('2026-07-31', range)).toBe(true)
    expect(inRange('2026-06-30', range)).toBe(false)
    expect(inRange('2026-08-01', range)).toBe(false)
  })

  it('treats a null bound as open', () => {
    expect(inRange('1999-01-01', { from: null, to: '2026-07-31' })).toBe(true)
    expect(inRange('2099-01-01', { from: '2026-07-01', to: null })).toBe(true)
    expect(inRange('2026-06-30', { from: '2026-07-01', to: null })).toBe(false)
    expect(inRange('2026-01-01', { from: null, to: null })).toBe(true)
  })
})

describe('shiftRange', () => {
  it('moves a calendar month by a month, whatever its length', () => {
    expect(shiftRange(monthRangeOf('2026-03'), -1)).toEqual(
      monthRangeOf('2026-02'),
    )
    expect(shiftRange(monthRangeOf('2026-12'), 1)).toEqual(
      monthRangeOf('2027-01'),
    )
  })

  it('moves a calendar year by a year', () => {
    expect(shiftRange({ from: '2026-01-01', to: '2026-12-31' }, -1)).toEqual({
      from: '2025-01-01',
      to: '2025-12-31',
    })
  })

  it('moves a whole quarter by a quarter', () => {
    expect(shiftRange({ from: '2026-04-01', to: '2026-06-30' }, -1)).toEqual({
      from: '2026-01-01',
      to: '2026-03-31',
    })
  })

  it('compares year-to-date with the same stretch of last year', () => {
    expect(shiftRange(presetRange('year-to-date', TODAY), -1)).toEqual({
      from: '2025-01-01',
      to: '2025-07-14',
    })
  })

  it('slides an arbitrary range by its own length', () => {
    expect(shiftRange({ from: '2026-06-15', to: '2026-07-14' }, -1)).toEqual({
      from: '2026-05-16',
      to: '2026-06-14',
    })
    expect(shiftRange({ from: '2026-07-10', to: '2026-07-14' }, 1)).toEqual({
      from: '2026-07-15',
      to: '2026-07-19',
    })
  })

  it('has nowhere to go from an open-ended range', () => {
    expect(shiftRange({ from: null, to: null }, -1)).toBeNull()
    expect(shiftRange({ from: '2026-01-01', to: null }, 1)).toBeNull()
  })
})

describe('labels', () => {
  it('prefer preset names, then months and years, then dates', () => {
    expect(rangeLabel(monthRangeOf('2026-07'), TODAY)).toBe('This month')
    expect(rangeLabel(monthRangeOf('2026-06'), TODAY)).toBe('Last month')
    expect(rangeLabel(monthRangeOf('2026-03'), TODAY)).toBe('March 2026')
    expect(rangeLabel({ from: '2024-01-01', to: '2024-12-31' }, TODAY)).toBe(
      '2024',
    )
    expect(rangeLabel({ from: null, to: null }, TODAY)).toBe('All time')
    expect(rangeLabel({ from: '2026-07-03', to: '2026-07-09' }, TODAY)).toBe(
      'Jul 3 – 9, 2026',
    )
  })

  it('spell out the dates compactly', () => {
    expect(rangeSpan(monthRangeOf('2026-12'))).toBe('Dec 1 – 31, 2026')
    expect(rangeSpan({ from: '2026-04-15', to: '2026-07-14' })).toBe(
      'Apr 15 – Jul 14, 2026',
    )
    expect(rangeSpan({ from: '2026-12-03', to: '2027-01-01' })).toBe(
      'Dec 3, 2026 – Jan 1, 2027',
    )
    expect(rangeSpan({ from: '2026-07-14', to: '2026-07-14' })).toBe(
      'Jul 14, 2026',
    )
    expect(rangeSpan({ from: '2026-03-04', to: null })).toBe(
      'Since Mar 4, 2026',
    )
    expect(rangeSpan({ from: null, to: '2026-03-04' })).toBe(
      'Up to Mar 4, 2026',
    )
    expect(rangeSpan({ from: null, to: null })).toBe('Everything')
  })

  it('spots a single calendar month', () => {
    expect(singleMonth(monthRangeOf('2026-02'))).toBe('2026-02')
    expect(singleMonth({ from: '2026-02-01', to: '2026-02-27' })).toBeNull()
    expect(singleMonth({ from: null, to: null })).toBeNull()
  })
})
