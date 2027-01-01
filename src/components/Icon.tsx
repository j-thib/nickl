// Line-icon set. Icons are stroked with currentColor so they inherit text
// colour. Used by navigation, the category picker, buttons and empty states.
//
// Drawing rules, so new icons sit comfortably next to the existing ones:
//
// - 24×24 grid with a 3-unit margin: every path stays within 3…21 on both
//   axes, which leaves ~2 units of clear space once the stroke is drawn.
// - Keyline sizes: 18×18 for round and square shapes, 18×14 for landscape
//   ones, 14×18 for portrait ones. Each icon is centred on (12, 12).
// - One stroke weight (1.75) with round caps and joins. Plus and check are
//   a touch heavier because they're mostly used small.
// - Outline only, fully opaque — no fills, tints or dashed strokes.
// - Corners of drawn shapes are rounded by 1–2.5 units; nothing is sharp
//   except where two strokes meet at a point.

type IconProps = {
  size?: number
  strokeWidth?: number
  className?: string
}

function Svg({
  size = 24,
  strokeWidth = 1.75,
  className,
  children,
}: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

// --- Navigation -------------------------------------------------------------

export function ReceiptIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-2.33-1.75L14.33 21 12 19.25 9.67 21l-2.34-1.75z" />
      <path d="M9 8h6M9 12h6" />
    </Svg>
  )
}

export function CalendarIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </Svg>
  )
}

/** Pie chart with one slice pulled out. */
export function ChartIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M11 5a8 8 0 1 0 8 8h-8z" />
      <path d="M14 3v7h7a7 7 0 0 0-7-7z" />
    </Svg>
  )
}

/** Two opposing arrows: money going each way. */
export function SwapIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M7 4 3 8l4 4M3 8h18" />
      <path d="m17 12 4 4-4 4M21 16H3" />
    </Svg>
  )
}

/** Clock — the activity history. */
export function ClockIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </Svg>
  )
}

// --- Controls ---------------------------------------------------------------

export function PlusIcon(p: IconProps) {
  return (
    <Svg strokeWidth={2} {...p}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  )
}

export function ArrowLeftIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </Svg>
  )
}

export function ArrowRightIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </Svg>
  )
}

export function SearchIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 4.5 4.5" />
    </Svg>
  )
}

/** Arrow into a tray — export / download. */
export function DownloadIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" />
      <path d="M5 19h14" />
    </Svg>
  )
}

export function CloseIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Svg>
  )
}

export function ChevronLeftIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m15 6-6 6 6 6" />
    </Svg>
  )
}

export function ChevronDownIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m6 9 6 6 6-6" />
    </Svg>
  )
}

export function ChevronRightIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m9 6 6 6-6 6" />
    </Svg>
  )
}

export function CheckIcon(p: IconProps) {
  return (
    <Svg strokeWidth={2} {...p}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Svg>
  )
}

/** Eight-tooth cog — settings. Generated geometry: tips at r=9, roots at r=6.9. */
export function GearIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M10.39 5.29 10.8 3.08 13.2 3.08 13.61 5.29 15.61 6.12 17.46 4.85 19.15 6.54 17.88 8.39 18.71 10.39 20.92 10.8 20.92 13.2 18.71 13.61 17.88 15.61 19.15 17.46 17.46 19.15 15.61 17.88 13.61 18.71 13.2 20.92 10.8 20.92 10.39 18.71 8.39 17.88 6.54 19.15 4.85 17.46 6.12 15.61 5.29 13.61 3.08 13.2 3.08 10.8 5.29 10.39 6.12 8.39 4.85 6.54 6.54 4.85 8.39 6.12z" />
      <circle cx="12" cy="12" r="3" />
    </Svg>
  )
}

export function UsersIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1" />
      <path d="M15.5 4.7a3.5 3.5 0 0 1 0 6.6M17.5 14.3A5 5 0 0 1 21 19v1" />
    </Svg>
  )
}

export function KeyIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <circle cx="8" cy="16" r="4" />
      <path d="M10.8 13.2 20 4M17 7l2.5 2.5M14 10l2 2" />
    </Svg>
  )
}

export function CopyIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M15 5.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h.5" />
    </Svg>
  )
}

export function TrashIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="m6 7 .9 12.1a1 1 0 0 0 1 .9h8.2a1 1 0 0 0 1-.9L18 7" />
      <path d="M10 11v5M14 11v5" />
    </Svg>
  )
}

// --- Category glyphs --------------------------------------------------------

export function CartIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3 4h2l2.4 10.6a1.5 1.5 0 0 0 1.5 1.2h8.4a1.5 1.5 0 0 0 1.5-1.2L20.5 7.5H5.8" />
      <circle cx="9.5" cy="19.5" r="1.25" />
      <circle cx="17.5" cy="19.5" r="1.25" />
    </Svg>
  )
}

export function BoltIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" />
    </Svg>
  )
}

export function HomeIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m4 10.5 8-6.5 8 6.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
      <path d="M10 20v-5h4v5" />
    </Svg>
  )
}

export function BoxIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="m21 8-9-5-9 5v8l9 5 9-5z" />
      <path d="m3 8 9 5 9-5M12 13v8" />
    </Svg>
  )
}

/** Fork and knife. */
export function ForkIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M6 3v6a2.5 2.5 0 0 0 5 0V3M8.5 3v18" />
      <path d="M18 21V3c-2.2 1.6-3.5 4.2-3.5 7.5V13H18" />
    </Svg>
  )
}

export function CarIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M4.5 17.5h15A1.5 1.5 0 0 0 21 16v-3.5l-2-5A2.2 2.2 0 0 0 17 6H7a2.2 2.2 0 0 0-2 1.5l-2 5V16a1.5 1.5 0 0 0 1.5 1.5z" />
      <path d="M3 12.5h18M6.5 17.5V20M17.5 17.5V20" />
    </Svg>
  )
}

export function TicketIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3 9V7a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v2a3 3 0 0 0 0 6v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-2a3 3 0 0 0 0-6z" />
      <path d="M14 6v2M14 11v2M14 16v2" />
    </Svg>
  )
}

/** Paper plane. */
export function PlaneIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M21 3 14.5 21 11 13 3 9.5z" />
      <path d="M21 3 11 13" />
    </Svg>
  )
}

export function TagIcon(p: IconProps) {
  return (
    <Svg {...p}>
      <path d="M3 11.6V4a1 1 0 0 1 1-1h7.6a1 1 0 0 1 .7.3l8.4 8.4a1 1 0 0 1 0 1.4l-7.6 7.6a1 1 0 0 1-1.4 0l-8.4-8.4a1 1 0 0 1-.3-.7z" />
      <circle cx="7.5" cy="7.5" r="1.25" />
    </Svg>
  )
}

/** Renders a category's glyph by name, falling back to the tag. */
export function CategoryGlyph({
  name,
  ...rest
}: IconProps & { name?: string | null }) {
  switch (name) {
    case 'cart':
      return <CartIcon {...rest} />
    case 'bolt':
      return <BoltIcon {...rest} />
    case 'home':
      return <HomeIcon {...rest} />
    case 'box':
      return <BoxIcon {...rest} />
    case 'fork':
      return <ForkIcon {...rest} />
    case 'car':
      return <CarIcon {...rest} />
    case 'ticket':
      return <TicketIcon {...rest} />
    case 'plane':
      return <PlaneIcon {...rest} />
    default:
      return <TagIcon {...rest} />
  }
}
