import { useState } from 'react'
import type { FormEvent } from 'react'
import Sheet from './Sheet'
import {
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from './Icon'
import {
  PRESETS,
  matchPreset,
  presetRange,
  rangeLabel,
  rangeSpan,
  shiftRange,
} from '../lib/dateRange'
import type { DateRange } from '../lib/dateRange'
import { todayISO } from '../lib/dates'

type Props = {
  range: DateRange
  setRange: (range: DateRange) => void
  /** Earliest and latest dates with anything on them; stepping stops there. */
  earliest: string | null
  latest: string | null
}

/**
 * Picks the period a tab reports on. Arrows step to the neighbouring period
 * (previous month, same stretch of last year, …); the pill opens the full
 * list of presets and a custom range. From `lg` up the presets are also laid
 * out inline so switching is one click.
 */
export default function DateRangeBar({
  range,
  setRange,
  earliest,
  latest,
}: Props) {
  const [open, setOpen] = useState(false)
  const today = todayISO()
  const active = matchPreset(range, today)
  const label = rangeLabel(range, today)
  const span = rangeSpan(range)

  const previous = shiftRange(range, -1)
  const next = shiftRange(range, 1)
  // Nothing to see before the first expense, or after both today and the
  // last (possibly future-dated) expense.
  const horizon = latest !== null && latest > today ? latest : today
  const canGoBack =
    previous !== null && earliest !== null && previous.to! >= earliest
  const canGoForward = next !== null && next.from! <= horizon

  const arrow =
    'w-10 h-10 shrink-0 grid place-items-center rounded-full text-ink/80 hover:bg-black/5 disabled:opacity-25 disabled:hover:bg-transparent transition'

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex flex-1 lg:flex-none items-center gap-1">
        <button
          type="button"
          onClick={() => previous && setRange(previous)}
          disabled={!canGoBack}
          aria-label="Previous period"
          className={arrow}
        >
          <ChevronLeftIcon size={19} />
        </button>

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-label={`Date range: ${label}, ${span}. Change`}
          className="flex-1 lg:flex-none lg:min-w-[210px] min-w-0 flex items-center gap-2.5 pl-3.5 pr-3 min-h-[44px] rounded-full card hover:border-black/15 transition text-left"
        >
          <CalendarIcon size={17} className="shrink-0 text-brand" />
          <span className="flex-1 min-w-0 flex items-baseline gap-2">
            <span className="text-[13.5px] font-semibold text-ink whitespace-nowrap">
              {label}
            </span>
            {span !== label && (
              <span className="min-w-0 truncate text-[12px] text-muted">
                {span}
              </span>
            )}
          </span>
          <ChevronDownIcon size={16} className="shrink-0 text-muted" />
        </button>

        <button
          type="button"
          onClick={() => next && setRange(next)}
          disabled={!canGoForward}
          aria-label="Next period"
          className={arrow}
        >
          <ChevronRightIcon size={19} />
        </button>
      </div>

      <div className="hidden lg:flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setRange(presetRange(p.id, today))}
            aria-pressed={active === p.id}
            className={`px-3 py-2 rounded-full text-[12.5px] font-semibold whitespace-nowrap transition ${
              active === p.id
                ? 'bg-ink text-card'
                : 'bg-black/[.04] text-muted hover:text-ink hover:bg-black/[.07]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {open && (
        <DateRangeSheet
          range={range}
          today={today}
          onClose={() => setOpen(false)}
          onPick={(picked) => {
            setRange(picked)
            setOpen(false)
          }}
        />
      )}
    </div>
  )
}

function DateRangeSheet({
  range,
  today,
  onClose,
  onPick,
}: {
  range: DateRange
  today: string
  onClose: () => void
  onPick: (range: DateRange) => void
}) {
  const active = matchPreset(range, today)
  const [from, setFrom] = useState(range.from ?? '')
  const [to, setTo] = useState(range.to ?? '')
  const backwards = from !== '' && to !== '' && from > to

  function handleCustom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (backwards) return
    onPick({ from: from || null, to: to || null })
  }

  return (
    <Sheet title="Date range" onClose={onClose}>
      <ul className="-mx-2 flex flex-col gap-0.5">
        {PRESETS.map((p) => {
          const resolved = presetRange(p.id, today)
          const selected = active === p.id
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onPick(resolved)}
                aria-pressed={selected}
                className={`w-full flex items-center gap-3 px-3 min-h-[48px] rounded-xl text-left transition-colors ${
                  selected ? 'bg-brand/10' : 'hover:bg-black/[.04]'
                }`}
              >
                <span
                  className={`flex-1 text-[15px] ${
                    selected ? 'font-semibold text-brand' : 'font-medium text-ink'
                  }`}
                >
                  {p.label}
                </span>
                <span className="text-[12.5px] text-muted">
                  {rangeSpan(resolved)}
                </span>
                <span className="w-4 shrink-0 text-brand">
                  {selected && <CheckIcon size={16} strokeWidth={2.4} />}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <form
        onSubmit={handleCustom}
        className="mt-4 pt-4 border-t border-line"
      >
        <div className="eyebrow mb-2.5">Custom range</div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="range-from" className="field-label">
              From
            </label>
            <input
              id="range-from"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
              className="field"
            />
          </div>
          <div>
            <label htmlFor="range-to" className="field-label">
              To
            </label>
            <input
              id="range-to"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
              className="field"
            />
          </div>
        </div>
        {backwards ? (
          <p role="alert" className="mt-2 text-[12.5px] font-medium text-danger">
            The start date is after the end date.
          </p>
        ) : (
          <p className="mt-2 text-[12.5px] text-muted">
            Leave either side empty to keep it open-ended.
          </p>
        )}
        <button
          type="submit"
          disabled={backwards}
          className="btn btn-primary w-full mt-4"
        >
          Apply range
        </button>
      </form>
    </Sheet>
  )
}
