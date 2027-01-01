import type { ReactNode } from 'react'
import { CheckIcon } from './Icon'
import { NicklWordmark } from './Wordmark'

const POINTS = [
  'Log who paid for what, with custom splits',
  'See spending by month and by category',
  'Settle up in the fewest possible payments',
]

/**
 * Frame for the signed-out screens. A single centred card on phones and
 * tablets; from `lg` up a brand panel takes the left half.
 */
export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-app lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <section className="hidden lg:flex relative flex-col justify-between overflow-hidden bg-brand p-12 xl:p-16 text-card">
        {/* The logo's diagonal, blown up: a clay disc setting into the corner. */}
        <span
          aria-hidden="true"
          className="absolute -right-48 -top-48 w-[460px] h-[460px] rounded-full bg-accent"
        />
        <span
          aria-hidden="true"
          className="absolute -right-48 -top-48 w-[460px] h-[460px] rounded-full border border-card/40 -translate-x-6 translate-y-6"
        />

        <NicklWordmark size={30} onDark />

        <div className="relative max-w-[480px]">
          <h1 className="font-display text-[56px] xl:text-[68px] leading-[1.02] tracking-[-0.015em]">
            Split expenses with friends.
          </h1>
          <ul className="mt-8 flex flex-col gap-3 text-[15px] text-card/90">
            {POINTS.map((point) => (
              <li key={point} className="flex items-center gap-3">
                <span className="grid place-items-center w-5 h-5 shrink-0 rounded-full bg-card/15">
                  <CheckIcon size={12} strokeWidth={2.6} />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-[13px] text-card/70">
          No fees, no ads, no premium tier.
        </p>
      </section>

      <section className="min-h-dvh flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[400px] animate-rise-in">
          <div className="lg:hidden text-center mb-8">
            <div className="inline-flex">
              <NicklWordmark size={52} />
            </div>
            <p className="mt-3 text-sm text-muted">
              Split expenses with friends.
            </p>
          </div>
          <div className="card rounded-3xl shadow-raised p-6 sm:p-7">
            {children}
          </div>
        </div>
      </section>
    </main>
  )
}
