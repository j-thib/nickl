import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react'
import type { ReactNode } from 'react'

/** An optional button on a toast — "Undo" after a delete, for example. */
export type ToastAction = { label: string; onClick: () => void }

type Toast = { id: number; message: string; action?: ToastAction }

type ToastContextValue = {
  show: (message: string, action?: ToastAction) => void
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined)

// A toast with a button stays up longer: there has to be time to read it,
// decide, and reach the button.
const DURATION_MS = 3000
const DURATION_WITH_ACTION_MS = 7000

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)

  const show = useCallback((message: string, action?: ToastAction) => {
    setToast({ id: Date.now() + Math.random(), message, action })
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(
      () => setToast(null),
      toast.action ? DURATION_WITH_ACTION_MS : DURATION_MS,
    )
    return () => clearTimeout(timer)
  }, [toast])

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {/* Sits clear of the bottom nav and FAB on phones; drops to the corner
          of the page on desktop where neither exists. */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] lg:bottom-8 z-[60] flex justify-center px-4 pointer-events-none"
      >
        {toast && (
          <div
            key={toast.id}
            className={`max-w-full flex items-center gap-1 bg-ink text-card text-sm font-medium rounded-full shadow-raised animate-pop-in ${
              toast.action ? 'pl-4 pr-1.5 py-1.5 pointer-events-auto' : 'px-4 py-2.5'
            }`}
          >
            <span className="truncate">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  const { onClick } = toast.action!
                  setToast(null)
                  onClick()
                }}
                className="shrink-0 px-3 min-h-[32px] rounded-full font-semibold text-[#EBB49A] hover:bg-white/10 transition outline-offset-0 focus-visible:outline-[#EBB49A]"
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider')
  }
  return ctx
}
