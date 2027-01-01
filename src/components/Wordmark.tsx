import { useId } from 'react'

type Props = {
  size?: number
  /** Light lettering, for use on the forest brand colour. */
  onDark?: boolean
}

export function NicklMark({ size = 32, onDark = false }: Props) {
  // Unique per instance: two marks sharing one clip-path id break as soon as
  // either of them is inside a `display: none` subtree.
  const clipId = useId()
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="32" cy="32" r="30" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="64" height="64" fill={onDark ? '#FAFAF8' : '#2F5D50'} />
        <polygon points="64,0 64,64 0,64" fill="#C97B5B" />
        <line x1="-2" y1="-2" x2="66" y2="66" stroke={onDark ? '#2F5D50' : '#FAFAF8'} strokeWidth="1" />
      </g>
    </svg>
  )
}

export function NicklWordmark({ size = 28, onDark = false }: Props) {
  return (
    <span
      className="inline-flex items-center"
      style={{ gap: size * 0.32 }}
      aria-label="Nickl"
    >
      <NicklMark size={size} onDark={onDark} />
      <span
        className={`font-sans font-bold ${onDark ? 'text-card' : 'text-ink'}`}
        style={{
          fontSize: size * 0.95,
          letterSpacing: -size * 0.02,
          lineHeight: 1,
        }}
      >
        nickl<span className="text-accent">.</span>
      </span>
    </span>
  )
}
