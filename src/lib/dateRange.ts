// Date-range filtering.
//
// A range is a pair of inclusive `YYYY-MM-DD` bounds, either of which may be
// open. Like the rest of the app it never touches timestamps, so "this month"
// means the viewer's calendar month regardless of timezone. Everything here is
// a pure function of the range and an explicit `today`, which keeps it
// testable and means the UI stores nothing but the two bounds.

import {
  MONTH_ABBR,
  dateInMonth,
  daysInMonth,
  monthKey,
  monthLabel,
  shiftMonth,
  todayISO,
} from './dates'

export type DateRange = {
  /** First day included, or null for "from the beginning". */
  from: string | null
  /** Last day included, or null for "no end". */
  to: string | null
}

export type PresetId =
  | 'this-month'
  | 'last-month'
  | 'last-30-days'
  | 'last-3-months'
  | 'year-to-date'
  | 'last-year'
  | 'all-time'

export const PRESETS: { id: PresetId; label: string }[] = [
  { id: 'this-month', label: 'This month' },
  { id: 'last-month', label: 'Last month' },
  { id: 'last-30-days', label: 'Last 30 days' },
  { id: 'last-3-months', label: 'Last 3 months' },
  { id: 'year-to-date', label: 'Year to date' },
  { id: 'last-year', label: 'Last year' },
  { id: 'all-time', label: 'All time' },
]

// --- ISO date arithmetic ------------------------------------------------------

function parts(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number)
  return [y, m, d]
}

function toISO(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

/** `('2026-12-31', 1)` -> `2027-01-01` */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = parts(iso)
  return toISO(new Date(y, m - 1, d + days))
}

/**
 * Move a date by whole months, clamping the day to the target month's length:
 * `('2026-03-31', -1)` -> `2026-02-28`.
 */
export function addMonths(iso: string, months: number): string {
  const key = shiftMonth(monthKey(iso), months)
  return dateInMonth(key, Math.min(parts(iso)[2], daysInMonth(key)))
}

/** Whole days from `a` to `b`; negative when `b` is earlier. */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = parts(a)
  const [by, bm, bd] = parts(b)
  return Math.round(
    (Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000,
  )
}

function firstOfMonth(key: string): string {
  return dateInMonth(key, 1)
}

function lastOfMonth(key: string): string {
  return dateInMonth(key, daysInMonth(key))
}

// --- Building ranges ----------------------------------------------------------

/** The whole of a `YYYY-MM` month. */
export function monthRangeOf(key: string): DateRange {
  return { from: firstOfMonth(key), to: lastOfMonth(key) }
}

export function presetRange(id: PresetId, today = todayISO()): DateRange {
  const month = monthKey(today)
  const year = today.slice(0, 4)
  switch (id) {
    case 'this-month':
      return monthRangeOf(month)
    case 'last-month':
      return monthRangeOf(shiftMonth(month, -1))
    case 'last-30-days':
      return { from: addDays(today, -29), to: today }
    case 'last-3-months':
      return { from: addDays(addMonths(today, -3), 1), to: today }
    case 'year-to-date':
      return { from: `${year}-01-01`, to: today }
    case 'last-year': {
      const last = String(Number(year) - 1)
      return { from: `${last}-01-01`, to: `${last}-12-31` }
    }
    case 'all-time':
      return { from: null, to: null }
  }
}

// --- Reading ranges -----------------------------------------------------------

export function inRange(iso: string, range: DateRange): boolean {
  if (range.from !== null && iso < range.from) return false
  if (range.to !== null && iso > range.to) return false
  return true
}

export function sameRange(a: DateRange, b: DateRange): boolean {
  return a.from === b.from && a.to === b.to
}

/** The preset a range corresponds to today, if any. */
export function matchPreset(
  range: DateRange,
  today = todayISO(),
): PresetId | null {
  for (const { id } of PRESETS) {
    if (sameRange(range, presetRange(id, today))) return id
  }
  return null
}

/** `YYYY-MM` when the range is exactly one calendar month, else null. */
export function singleMonth(range: DateRange): string | null {
  if (range.from === null || range.to === null) return null
  const key = monthKey(range.from)
  return sameRange(range, monthRangeOf(key)) ? key : null
}

/** The year when the range is exactly one calendar year, else null. */
function singleYear(range: DateRange): string | null {
  if (range.from === null || range.to === null) return null
  const year = range.from.slice(0, 4)
  return range.from === `${year}-01-01` && range.to === `${year}-12-31`
    ? year
    : null
}

/** Number of whole calendar months spanned, when the range is month-aligned. */
function wholeMonths(range: DateRange): number | null {
  if (range.from === null || range.to === null) return null
  const start = monthKey(range.from)
  const end = monthKey(range.to)
  if (range.from !== firstOfMonth(start) || range.to !== lastOfMonth(end)) {
    return null
  }
  const [sy, sm] = start.split('-').map(Number)
  const [ey, em] = end.split('-').map(Number)
  return (ey - sy) * 12 + (em - sm) + 1
}

/**
 * Step a range to the period before (`-1`) or after (`+1`) it. How far depends
 * on the range's shape, so the step always lands on a like-for-like period:
 *
 * - whole calendar months move by that many months (Feb -> Jan, 2026 -> 2025);
 * - a range starting on Jan 1 moves by a year, which makes "year to date"
 *   compare against the same stretch of last year;
 * - anything else slides by its own length in days.
 *
 * Open-ended ranges have no neighbouring period and return null.
 */
export function shiftRange(range: DateRange, direction: 1 | -1): DateRange | null {
  if (range.from === null || range.to === null) return null

  const months = wholeMonths(range)
  if (months !== null) {
    const start = shiftMonth(monthKey(range.from), months * direction)
    const end = shiftMonth(monthKey(range.to), months * direction)
    return { from: firstOfMonth(start), to: lastOfMonth(end) }
  }

  if (
    range.from.slice(5) === '01-01' &&
    range.from.slice(0, 4) === range.to.slice(0, 4)
  ) {
    return {
      from: addMonths(range.from, 12 * direction),
      to: addMonths(range.to, 12 * direction),
    }
  }

  const length = daysBetween(range.from, range.to) + 1
  return {
    from: addDays(range.from, length * direction),
    to: addDays(range.to, length * direction),
  }
}

// --- Labels -------------------------------------------------------------------

function dayLabel(iso: string, withYear: boolean): string {
  const [y, m, d] = parts(iso)
  return `${MONTH_ABBR[m - 1]} ${d}${withYear ? `, ${y}` : ''}`
}

/** The literal dates: `Dec 1 – 31, 2026`, `Dec 3, 2026 – Jan 1, 2027`, `Since Mar 4, 2026`. */
export function rangeSpan(range: DateRange): string {
  const { from, to } = range
  if (from === null && to === null) return 'Everything'
  if (from === null) return `Up to ${dayLabel(to!, true)}`
  if (to === null) return `Since ${dayLabel(from, true)}`
  if (from === to) return dayLabel(from, true)
  if (from.slice(0, 4) !== to.slice(0, 4)) {
    return `${dayLabel(from, true)} – ${dayLabel(to, true)}`
  }
  if (monthKey(from) === monthKey(to)) {
    return `${dayLabel(from, false)} – ${parts(to)[2]}, ${to.slice(0, 4)}`
  }
  return `${dayLabel(from, false)} – ${dayLabel(to, true)}`
}

/**
 * The friendliest name for a range: a preset's name while it still applies,
 * then `December 2026` / `2026` for whole months and years, and the literal
 * dates for anything else.
 */
export function rangeLabel(range: DateRange, today = todayISO()): string {
  const preset = matchPreset(range, today)
  if (preset) return PRESETS.find((p) => p.id === preset)!.label
  const month = singleMonth(range)
  if (month) return monthLabel(month)
  const year = singleYear(range)
  if (year) return year
  return rangeSpan(range)
}
