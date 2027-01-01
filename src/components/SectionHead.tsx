import type { ReactNode } from 'react'

type Props = {
  label: string
  trailing?: ReactNode
  /** Top spacing; override where the heading opens a column. */
  className?: string
}

/** Small-caps heading above a list or panel, with an optional right-hand note. */
export default function SectionHead({
  label,
  trailing,
  className = 'pt-6',
}: Props) {
  return (
    <div
      className={`eyebrow flex items-baseline justify-between gap-3 px-1 pb-2 ${className}`}
    >
      <h2>{label}</h2>
      {trailing && <span className="shrink-0">{trailing}</span>}
    </div>
  )
}
