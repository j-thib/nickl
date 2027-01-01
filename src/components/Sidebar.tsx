import { ArrowLeftIcon, GearIcon, PlusIcon } from './Icon'
import { NicklWordmark } from './Wordmark'
import Avatar from './Avatar'
import { TABS } from './tabs'
import type { TabKey } from './tabs'

type Props = {
  groupName: string
  tab: TabKey
  setTab: (tab: TabKey) => void
  onBack: () => void
  onOpenSettings: () => void
  onAddExpense: () => void
  /** False while the group is still loading — there's nothing to split yet. */
  canAddExpense: boolean
}

/** Desktop navigation rail for a group. Hidden below `lg`. */
export default function Sidebar({
  groupName,
  tab,
  setTab,
  onBack,
  onOpenSettings,
  onAddExpense,
  canAddExpense,
}: Props) {
  return (
    <aside className="hidden lg:flex fixed inset-y-0 left-0 z-20 w-64 flex-col gap-6 border-r border-line bg-card/70 px-4 py-5">
      <div className="px-2">
        <NicklWordmark size={24} />
      </div>

      <div>
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 px-2 py-1.5 -ml-0.5 rounded-lg text-[12.5px] font-semibold text-muted hover:text-ink hover:bg-black/[.04] transition"
        >
          <ArrowLeftIcon size={15} /> All groups
        </button>
        <div className="mt-2 flex items-center gap-3 px-2">
          <Avatar name={groupName} size={38} tile />
          <span className="min-w-0 text-[15px] font-semibold leading-tight text-ink line-clamp-2">
            {groupName}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onAddExpense}
        disabled={!canAddExpense}
        className="btn btn-primary w-full"
      >
        <PlusIcon size={18} strokeWidth={2.2} /> Add expense
      </button>

      <nav aria-label="Main" className="flex flex-col gap-1">
        {TABS.map(({ key, label, Icon }) => {
          const active = key === tab
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors ${
                active
                  ? 'bg-brand/10 text-brand font-semibold'
                  : 'text-ink/70 font-medium hover:bg-black/[.04] hover:text-ink'
              }`}
            >
              <Icon size={20} strokeWidth={active ? 2 : 1.7} />
              {label}
            </button>
          )
        })}
      </nav>

      <button
        type="button"
        onClick={onOpenSettings}
        className="mt-auto flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-ink/70 hover:bg-black/[.04] hover:text-ink transition-colors"
      >
        <GearIcon size={20} strokeWidth={1.7} /> Group settings
      </button>
    </aside>
  )
}
