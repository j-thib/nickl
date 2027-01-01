import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react'
import type { ReactNode } from 'react'

type Toast = { id: number; message: string }

type ToastContextValue = {
  show: (message: string) => void
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)

  const show = useCallback((message: string) => {
    setToast({ id: Date.now() + Math.random(), message })
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3000)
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
            className="max-w-full bg-ink text-card text-sm font-medium px-4 py-2.5 rounded-full shadow-raised animate-pop-in"
          >
            <span className="truncate">{toast.message}</span>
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
