import { TABS } from './tabs'
import type { TabKey } from './tabs'

type Props = {
  tab: TabKey
  setTab: (tab: TabKey) => void
}

/** Phone + tablet navigation. From `lg` up the sidebar takes over. */
export default function BottomNav({ tab, setTab }: Props) {
  const activeIndex = TABS.findIndex((t) => t.key === tab)

  return (
    <nav
      aria-label="Main"
      className="lg:hidden fixed bottom-0 inset-x-0 z-20 border-t border-line bg-card/90 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
    >
      <div
        className="relative max-w-[480px] sm:max-w-[640px] mx-auto grid"
        style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}
      >
        {/* Sliding indicator above the active item. */}
        <span
          aria-hidden="true"
          className="absolute top-0 left-0 flex justify-center transition-transform duration-300 ease-out pointer-events-none"
          style={{
            width: `${100 / TABS.length}%`,
            transform: `translateX(${activeIndex * 100}%)`,
          }}
        >
          <span className="w-8 h-[3px] rounded-b-full bg-brand" />
        </span>

        {TABS.map(({ key, label, Icon }) => {
          const active = key === tab
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center gap-1 pt-3 pb-2 min-h-[58px] text-[11px] transition-colors -outline-offset-2 ${
                active
                  ? 'text-brand font-semibold'
                  : 'text-muted font-medium hover:text-ink'
              }`}
            >
              <Icon size={23} strokeWidth={active ? 2 : 1.7} />
              {label}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
