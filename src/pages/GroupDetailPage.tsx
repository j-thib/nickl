import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { supabase } from '../lib/supabase'
import { CenteredSpinner } from '../components/Spinner'
import BottomNav from '../components/BottomNav'
import { TABS } from '../components/tabs'
import type { TabKey } from '../components/tabs'
import Sidebar from '../components/Sidebar'
import { ArrowLeftIcon, GearIcon, PlusIcon } from '../components/Icon'
import { DEFAULT_CATEGORIES, sortCategories } from '../lib/categories'
import { monthKey, monthRange, todayISO } from '../lib/dates'
import {
  inRange,
  monthRangeOf,
  presetRange,
  singleMonth,
} from '../lib/dateRange'
import type { DateRange } from '../lib/dateRange'
import { expenseChanges } from '../lib/activity'
import type {
  ActivityAction,
  ActivityDetails,
  ActivityEntry,
} from '../lib/activity'
import ExpensesTab from './group/ExpensesTab'
import CalendarTab from './group/CalendarTab'
import CategoriesTab from './group/CategoriesTab'
import SettleTab from './group/SettleTab'
import ActivityTab from './group/ActivityTab'
import ExpenseSheet from './group/ExpenseSheet'
import CategorySheet from './group/CategorySheet'
import PaymentSheet from './group/PaymentSheet'
import type { CategoryMap, ExpenseWithSplits } from './group/types'
import type {
  ExpenseCategory,
  Group,
  GroupMember,
  Json,
  Payment,
} from '../lib/database.types'

type ExpenseSheetState =
  | { mode: 'new' }
  | { mode: 'edit'; expense: ExpenseWithSplits }
  | null

type CategorySheetState =
  | { mode: 'new' }
  | { mode: 'edit'; category: ExpenseCategory }
  | null

// How much history the Activity tab loads.
const ACTIVITY_LIMIT = 200

// Content column: phone width, a little wider on tablets, full dashboard
// width once the sidebar is showing.
const COLUMN = 'max-w-[480px] sm:max-w-[640px] lg:max-w-[1080px] mx-auto'

type Props = {
  group: Group
  onBack: () => void
  onOpenSettings: () => void
}

export default function GroupDetailPage({
  group,
  onBack,
  onOpenSettings,
}: Props) {
  const { user } = useAuth()
  const { show: showToast } = useToast()
  const [tab, setTab] = useState<TabKey>('expenses')
  const [members, setMembers] = useState<GroupMember[]>([])
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [expenses, setExpenses] = useState<ExpenseWithSplits[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [activity, setActivity] = useState<ActivityEntry[]>([])
  const [activityError, setActivityError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Two period selections: the calendar works a month at a time, while the
  // expense list and category breakdown take any date range. They move
  // together for as long as the range is itself a single month.
  const [month, setMonthState] = useState(() => monthKey(todayISO()))
  const [range, setRangeState] = useState<DateRange>(() =>
    presetRange('this-month'),
  )
  const [filterCategoryId, setFilterCategoryId] = useState<string | null>(null)
  const [expenseSheet, setExpenseSheet] = useState<ExpenseSheetState>(null)
  const [categorySheet, setCategorySheet] = useState<CategorySheetState>(null)
  const [paymentSheetOpen, setPaymentSheetOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const [membersRes, categoriesRes, expensesRes, paymentsRes, activityRes] =
      await Promise.all([
        supabase
          .from('group_members')
          .select('*')
          .eq('group_id', group.id)
          .order('joined_at'),
        supabase
          .from('expense_categories')
          .select('*')
          .eq('group_id', group.id),
        supabase
          .from('expenses')
          .select('*, splits:expense_splits(*)')
          .eq('group_id', group.id)
          .order('spent_at', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('payments')
          .select('*')
          .eq('group_id', group.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('activity_log')
          .select('*')
          .eq('group_id', group.id)
          .order('created_at', { ascending: false })
          .limit(ACTIVITY_LIMIT),
      ])

    // activityRes is deliberately left out — see below.
    const failed = [membersRes, categoriesRes, expensesRes, paymentsRes].find(
      (r) => r.error,
    )
    if (failed?.error) {
      setError(failed.error.message)
      setLoading(false)
      return
    }

    setMembers(membersRes.data ?? [])
    setExpenses((expensesRes.data ?? []) as ExpenseWithSplits[])
    setPayments(paymentsRes.data ?? [])
    // The log is a convenience: if it can't be read, say so on its own tab
    // and leave the rest of the group usable.
    setActivity((activityRes.data ?? []) as unknown as ActivityEntry[])
    setActivityError(activityRes.error?.message ?? null)

    // First visit to a group: give it a starter set of categories. The unique
    // (group_id, name) index makes this safe if two members race.
    let cats = categoriesRes.data ?? []
    if (cats.length === 0) {
      const { error: seedError } = await supabase
        .from('expense_categories')
        .upsert(
          DEFAULT_CATEGORIES.map((c, i) => ({
            ...c,
            group_id: group.id,
            sort_order: i,
          })),
          { onConflict: 'group_id,name', ignoreDuplicates: true },
        )
      if (!seedError) {
        const { data: seeded } = await supabase
          .from('expense_categories')
          .select('*')
          .eq('group_id', group.id)
        cats = seeded ?? []
      }
    }
    setCategories(sortCategories(cats))
    setLoading(false)
  }, [group.id])

  useEffect(() => {
    void load()
  }, [load])

  const nameById = useMemo(() => {
    const map: Record<string, string> = {}
    for (const member of members) map[member.user_id] = member.display_name
    return map
  }, [members])

  const categoryMap = useMemo<CategoryMap>(() => {
    const map: CategoryMap = {}
    for (const c of categories) map[c.id] = c
    return map
  }, [categories])

  const months = useMemo(
    () => monthRange(expenses.map((e) => e.spent_at)),
    [expenses],
  )

  // A month can drop out of range when its last expense is deleted — fall
  // back to the newest one rather than showing an empty scrubber selection.
  const activeMonth =
    months.includes(month) || months.length === 0
      ? month
      : months[months.length - 1]

  function setMonth(next: string) {
    setMonthState(next)
    if (singleMonth(range)) setRangeState(monthRangeOf(next))
  }

  function setRange(next: DateRange) {
    setRangeState(next)
    const asMonth = singleMonth(next)
    if (asMonth) setMonthState(asMonth)
  }

  const { earliest, latest } = useMemo(() => {
    let lo: string | null = null
    let hi: string | null = null
    for (const e of expenses) {
      if (lo === null || e.spent_at < lo) lo = e.spent_at
      if (hi === null || e.spent_at > hi) hi = e.spent_at
    }
    return { earliest: lo, latest: hi }
  }, [expenses])

  /**
   * Adds an entry to the activity log. Best effort by design: the change it
   * describes has already been saved, so a failure here is logged to the
   * console and never surfaces as an error on the change itself.
   */
  async function recordActivity(
    action: ActivityAction,
    entityId: string,
    details: ActivityDetails,
  ) {
    if (!user) return
    const { data, error: logError } = await supabase
      .from('activity_log')
      .insert({
        group_id: group.id,
        actor_id: user.id,
        action,
        entity_id: entityId,
        details: details as unknown as Json,
      })
      .select()
      .single()
    if (logError || !data) {
      console.warn('Could not write to the activity log', logError)
      return
    }
    setActivity((prev) =>
      [data as unknown as ActivityEntry, ...prev].slice(0, ACTIVITY_LIMIT),
    )
  }

  const paymentDetails = (payment: Payment): ActivityDetails => ({
    amount: Number(payment.amount),
    from_name: nameById[payment.paid_by] ?? 'Unknown',
    to_name: nameById[payment.paid_to] ?? 'Unknown',
  })

  function handleExpenseSaved(expense: ExpenseWithSplits) {
    const isEdit = expenseSheet?.mode === 'edit'
    const summary = {
      description: expense.description,
      amount: Number(expense.amount),
    }
    if (expenseSheet?.mode === 'edit') {
      const changes = expenseChanges(expenseSheet.expense, expense, {
        nameById,
        categoryMap,
      })
      // Saving without changing anything isn't worth an entry.
      if (changes.length > 0) {
        void recordActivity('expense_edited', expense.id, { ...summary, changes })
      }
    } else {
      void recordActivity('expense_added', expense.id, summary)
    }
    setExpenses((prev) =>
      isEdit
        ? prev.map((e) => (e.id === expense.id ? expense : e))
        : [expense, ...prev],
    )
    setExpenseSheet(null)
    // Make sure the expense is visible right away: the calendar jumps to its
    // month, and the range follows only if the expense fell outside it.
    const landed = monthKey(expense.spent_at)
    setMonthState(landed)
    if (!inRange(expense.spent_at, range)) setRangeState(monthRangeOf(landed))
    showToast(isEdit ? 'Expense updated' : 'Expense added')
  }

  function handleExpenseDeleted(expenseId: string) {
    const deleted = expenses.find((e) => e.id === expenseId)
    setExpenses((prev) => prev.filter((e) => e.id !== expenseId))
    setExpenseSheet(null)
    if (!deleted) {
      showToast('Expense deleted')
      return
    }
    void recordActivity('expense_deleted', expenseId, {
      description: deleted.description,
      amount: Number(deleted.amount),
      expense: deleted,
    })
    showToast('Expense deleted', {
      label: 'Undo',
      onClick: () => void restoreExpense(deleted),
    })
  }

  /**
   * Puts a deleted expense back exactly as it was — same id, same timestamps,
   * same shares. Used by the Undo toast and by Restore in the activity log.
   */
  async function restoreExpense(expense: ExpenseWithSplits) {
    const { splits, ...row } = expense
    const { error: expenseError } = await supabase.from('expenses').insert(row)
    if (expenseError) {
      showToast(`Couldn’t restore: ${expenseError.message}`)
      return
    }
    const { error: splitsError } = await supabase
      .from('expense_splits')
      .insert(splits)
    if (splitsError) {
      // Don't leave an expense behind that nobody owes anything on.
      await supabase.from('expenses').delete().eq('id', row.id)
      showToast(`Couldn’t restore: ${splitsError.message}`)
      return
    }
    setExpenses((prev) =>
      [expense, ...prev.filter((e) => e.id !== expense.id)].sort(
        (a, b) =>
          b.spent_at.localeCompare(a.spent_at) ||
          b.created_at.localeCompare(a.created_at),
      ),
    )
    void recordActivity('expense_restored', expense.id, {
      description: expense.description,
      amount: Number(expense.amount),
    })
    showToast('Expense restored')
  }

  function handleCategorySaved(category: ExpenseCategory) {
    const isEdit = categorySheet?.mode === 'edit'
    setCategories((prev) =>
      sortCategories(
        isEdit
          ? prev.map((c) => (c.id === category.id ? category : c))
          : [...prev, category],
      ),
    )
    setCategorySheet(null)
    showToast(isEdit ? 'Category updated' : 'Category created')
  }

  function handleCategoryDeleted(categoryId: string) {
    setCategories((prev) => prev.filter((c) => c.id !== categoryId))
    // The FK is ON DELETE SET NULL, so its expenses survive as uncategorized.
    setExpenses((prev) =>
      prev.map((e) =>
        e.category_id === categoryId ? { ...e, category_id: null } : e,
      ),
    )
    setFilterCategoryId((prev) => (prev === categoryId ? null : prev))
    setCategorySheet(null)
    showToast('Category deleted')
  }

  function handlePaymentSaved(payment: Payment) {
    setPayments((prev) => [payment, ...prev])
    setPaymentSheetOpen(false)
    void recordActivity('payment_recorded', payment.id, paymentDetails(payment))
    showToast('Payment recorded')
  }

  async function handleDeletePayment(paymentId: string) {
    const { error: deleteError } = await supabase
      .from('payments')
      .delete()
      .eq('id', paymentId)
    if (deleteError) {
      setError(deleteError.message)
      return
    }
    const deleted = payments.find((p) => p.id === paymentId)
    setPayments((prev) => prev.filter((p) => p.id !== paymentId))
    if (!deleted) {
      showToast('Payment deleted')
      return
    }
    void recordActivity('payment_deleted', paymentId, {
      ...paymentDetails(deleted),
      payment: deleted,
    })
    showToast('Payment deleted', {
      label: 'Undo',
      onClick: () => void restorePayment(deleted),
    })
  }

  async function restorePayment(payment: Payment) {
    const { error: insertError } = await supabase
      .from('payments')
      .insert(payment)
    if (insertError) {
      showToast(`Couldn’t restore: ${insertError.message}`)
      return
    }
    setPayments((prev) =>
      [payment, ...prev.filter((p) => p.id !== payment.id)].sort((a, b) =>
        b.created_at.localeCompare(a.created_at),
      ),
    )
    void recordActivity('payment_restored', payment.id, paymentDetails(payment))
    showToast('Payment restored')
  }

  const showFab = !loading && (tab === 'expenses' || tab === 'calendar')
  const openNewExpense = () => setExpenseSheet({ mode: 'new' })

  return (
    <main className="min-h-screen bg-app pb-28 lg:pb-16 lg:pl-64">
      <Sidebar
        groupName={group.name}
        tab={tab}
        setTab={setTab}
        onBack={onBack}
        onOpenSettings={onOpenSettings}
        onAddExpense={openNewExpense}
        canAddExpense={!loading}
      />

      <Header group={group} onBack={onBack} onOpenSettings={onOpenSettings} />

      <div className={`${COLUMN} px-4 sm:px-6 lg:px-10 pt-1 lg:pt-8`}>
        {/* Desktop page title — the sidebar already names the group. */}
        <h1 className="hidden lg:block mb-5 font-display text-[30px] leading-none tracking-[-0.01em] text-ink">
          {TABS.find((t) => t.key === tab)?.label}
        </h1>

        {error && (
          <div role="alert" className="alert-error mb-4">
            {error}
          </div>
        )}

        {loading ? (
          <CenteredSpinner label="Loading expenses" />
        ) : (
          <div key={tab} className="animate-rise-in">
            {tab === 'expenses' ? (
              <ExpensesTab
                groupName={group.name}
                expenses={expenses}
                categories={categories}
                categoryMap={categoryMap}
                nameById={nameById}
                memberCount={members.length}
                currentUserId={user?.id}
                range={range}
                setRange={setRange}
                earliest={earliest}
                latest={latest}
                filterCategoryId={filterCategoryId}
                setFilterCategoryId={setFilterCategoryId}
                onOpen={(expense) => setExpenseSheet({ mode: 'edit', expense })}
              />
            ) : tab === 'calendar' ? (
              <CalendarTab
                expenses={expenses}
                categoryMap={categoryMap}
                nameById={nameById}
                memberCount={members.length}
                currentUserId={user?.id}
                month={activeMonth}
                setMonth={setMonth}
                months={months}
                onOpen={(expense) => setExpenseSheet({ mode: 'edit', expense })}
              />
            ) : tab === 'categories' ? (
              <CategoriesTab
                expenses={expenses}
                categories={categories}
                group={group}
                members={members}
                range={range}
                setRange={setRange}
                earliest={earliest}
                latest={latest}
                onEditCategory={(category) =>
                  setCategorySheet({ mode: 'edit', category })
                }
                onNewCategory={() => setCategorySheet({ mode: 'new' })}
                onDrillDown={(categoryId) => {
                  setFilterCategoryId(categoryId)
                  setTab('expenses')
                }}
              />
            ) : tab === 'settle' ? (
              <SettleTab
                expenses={expenses}
                payments={payments}
                members={members}
                nameById={nameById}
                currentUserId={user?.id}
                onRecordPayment={() => setPaymentSheetOpen(true)}
                onDeletePayment={handleDeletePayment}
              />
            ) : (
              <ActivityTab
                entries={activity}
                error={activityError}
                nameById={nameById}
                currentUserId={user?.id}
                expenses={expenses}
                payments={payments}
                onOpenExpense={(expense) =>
                  setExpenseSheet({ mode: 'edit', expense })
                }
                onRestoreExpense={(expense) => void restoreExpense(expense)}
                onRestorePayment={(payment) => void restorePayment(payment)}
              />
            )}
          </div>
        )}
      </div>

      {/* Floating add button for phones and tablets, pinned to the content
          column rather than the viewport edge. Desktop uses the sidebar. */}
      {showFab && (
        <div className="lg:hidden fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+4.75rem)] z-20 pointer-events-none">
          <div className={`${COLUMN} px-4 sm:px-6 flex justify-end`}>
            <button
              type="button"
              onClick={openNewExpense}
              aria-label="Add expense"
              className="pointer-events-auto w-14 h-14 rounded-full bg-brand text-white shadow-raised hover:bg-brand-dark active:scale-95 transition grid place-items-center"
            >
              <PlusIcon size={24} strokeWidth={2.2} />
            </button>
          </div>
        </div>
      )}

      <BottomNav tab={tab} setTab={setTab} />

      {expenseSheet && (
        <ExpenseSheet
          group={group}
          members={members}
          categories={categories}
          currentUserId={user?.id ?? ''}
          existing={expenseSheet.mode === 'edit' ? expenseSheet.expense : null}
          defaultCategoryId={
            filterCategoryId && categoryMap[filterCategoryId]
              ? filterCategoryId
              : null
          }
          defaultDate={
            tab === 'calendar'
              ? defaultDateForMonth(activeMonth)
              : defaultDateForRange(range)
          }
          onClose={() => setExpenseSheet(null)}
          onSaved={handleExpenseSaved}
          onDeleted={handleExpenseDeleted}
        />
      )}

      {categorySheet && (
        <CategorySheet
          group={group}
          members={members}
          existing={
            categorySheet.mode === 'edit' ? categorySheet.category : null
          }
          nextSortOrder={categories.length}
          onClose={() => setCategorySheet(null)}
          onSaved={handleCategorySaved}
          onDeleted={handleCategoryDeleted}
        />
      )}

      {paymentSheetOpen && (
        <PaymentSheet
          group={group}
          members={members}
          currentUserId={user?.id ?? ''}
          onClose={() => setPaymentSheetOpen(false)}
          onSaved={handlePaymentSaved}
        />
      )}
    </main>
  )
}

/**
 * Date to pre-fill a new expense with on the calendar: today when the current
 * month is on screen, otherwise the 1st of whichever month is being browsed.
 */
function defaultDateForMonth(month: string): string {
  const today = todayISO()
  return monthKey(today) === month ? today : `${month}-01`
}

/**
 * Same idea for a date range: today when the range covers it, otherwise the
 * end of the range nearest to today, so the new expense lands in view.
 */
function defaultDateForRange(range: DateRange): string {
  const today = todayISO()
  if (inRange(today, range)) return today
  if (range.to !== null && range.to < today) return range.to
  return range.from ?? today
}

/** Phone + tablet top bar. Desktop gets the same controls from the sidebar. */
function Header({
  group,
  onBack,
  onOpenSettings,
}: {
  group: Group
  onBack: () => void
  onOpenSettings: () => void
}) {
  const iconButton =
    'w-11 h-11 shrink-0 grid place-items-center rounded-full text-ink/75 hover:bg-black/5 hover:text-ink transition'
  return (
    <header className="lg:hidden sticky top-0 z-10 bg-app/85 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
      <div className={`${COLUMN} px-2 sm:px-4 py-1.5 flex items-center gap-1.5`}>
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to groups"
          className={iconButton}
        >
          <ArrowLeftIcon size={20} />
        </button>
        <h1 className="flex-1 min-w-0 text-center text-[17px] font-semibold tracking-[-0.01em] text-ink truncate">
          {group.name}
        </h1>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Group settings"
          className={iconButton}
        >
          <GearIcon size={20} />
        </button>
      </div>
    </header>
  )
}
