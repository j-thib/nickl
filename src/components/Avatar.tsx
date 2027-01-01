import { CATEGORY_COLORS } from '../lib/categories'

type Props = {
  name: string
  size?: number
  /** Square-ish tile instead of a circle — used for groups rather than people. */
  tile?: boolean
}

/** Stable palette pick for a name, so the same person is always the same colour. */
function colorFor(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0
  }
  return CATEGORY_COLORS[Math.abs(hash) % CATEGORY_COLORS.length]
}

/** Initials bubble — up to two letters, derived from the display name. */
export default function Avatar({ name, size = 34, tile = false }: Props) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toUpperCase()
  return (
    <span
      className={`shrink-0 grid place-items-center font-bold text-white select-none ${
        tile ? 'rounded-[30%]' : 'rounded-full'
      }`}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        background: colorFor(name.trim().toLowerCase()),
      }}
      aria-hidden="true"
    >
      {initials || '?'}
    </span>
  )
}
