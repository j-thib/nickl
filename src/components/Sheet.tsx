import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'
import { CloseIcon } from './Icon'

type SheetProps = {
  title: string
  onClose: () => void
  children: ReactNode
}

// Sheets can stack (a confirm over a form); only the first one locks the page
// and only the last one to close unlocks it.
let openSheets = 0

/**
 * Modal surface: a bottom sheet on phones, a centred dialog from `sm` up.
 * Closes on backdrop click or Escape, and holds the page still behind it.
 *
 * Rendered into <body> so it always covers the viewport, wherever it's
 * declared: a `position: fixed` element inside a transformed ancestor (an
 * animating tab, say) would otherwise be positioned against that ancestor.
 */
export default function Sheet({ title, onClose, children }: SheetProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current()
      }
    }
    document.addEventListener('keydown', onKey)

    openSheets += 1
    const previousOverflow = document.body.style.overflow
    if (openSheets === 1) document.body.style.overflow = 'hidden'

    // Hand focus back to whatever opened the sheet once it closes.
    const opener = document.activeElement as HTMLElement | null
    if (!panelRef.current?.contains(document.activeElement)) {
      panelRef.current?.focus()
    }

    return () => {
      document.removeEventListener('keydown', onKey)
      openSheets -= 1
      if (openSheets === 0) document.body.style.overflow = previousOverflow
      opener?.focus?.()
    }
  }, [])

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/45 backdrop-blur-[2px] animate-fade-in sm:p-6"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative w-full sm:w-[460px] sm:max-w-full max-h-[92dvh] sm:max-h-[88dvh] flex flex-col bg-card rounded-t-[28px] sm:rounded-3xl shadow-sheet outline-none animate-sheet-in sm:animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Grab handle — a visual cue on phones that this is a sheet. */}
        <span
          aria-hidden="true"
          className="sm:hidden absolute top-2 left-1/2 -translate-x-1/2 w-9 h-1 rounded-full bg-black/15"
        />
        <div className="shrink-0 flex items-center justify-between gap-3 pl-6 pr-3 pt-5 sm:pt-4 pb-2">
          <h2
            id={titleId}
            className="text-[17px] font-semibold tracking-[-0.01em] text-ink"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 shrink-0 grid place-items-center rounded-full text-muted hover:text-ink hover:bg-black/5 transition"
            aria-label="Close"
          >
            <CloseIcon size={20} />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-6 pt-2 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  )
}
