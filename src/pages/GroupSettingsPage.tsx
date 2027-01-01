import { useCallback, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { supabase } from '../lib/supabase'
import { CenteredSpinner } from '../components/Spinner'
import SplitSlider from '../components/SplitSlider'
import Avatar from '../components/Avatar'
import { ArrowLeftIcon, CopyIcon, PlusIcon, TrashIcon } from '../components/Icon'
import { writeActivity } from '../lib/activityLog'
import { toMember } from '../lib/members'
import type { Group, GroupMember } from '../lib/database.types'

type Props = {
  group: Group
  onBack: () => void
  onLeft: () => void
  onGroupUpdated: (group: Group) => void
}

export default function GroupSettingsPage({
  group,
  onBack,
  onLeft,
  onGroupUpdated,
}: Props) {
  const { user, updatePassword } = useAuth()
  const { show: showToast } = useToast()

  const [members, setMembers] = useState<GroupMember[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [editingGroupName, setEditingGroupName] = useState(false)
  const [groupNameDraft, setGroupNameDraft] = useState(group.name)
  const [savingGroupName, setSavingGroupName] = useState(false)

  const [editingDisplayName, setEditingDisplayName] = useState(false)
  const [displayNameDraft, setDisplayNameDraft] = useState('')
  const [savingDisplayName, setSavingDisplayName] = useState(false)

  const [editingPassword, setEditingPassword] = useState(false)
  const [currentPasswordDraft, setCurrentPasswordDraft] = useState('')
  const [newPasswordDraft, setNewPasswordDraft] = useState('')
  const [confirmPasswordDraft, setConfirmPasswordDraft] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)
  // Kept separate from `error` so it renders inside the password form.
  const [passwordError, setPasswordError] = useState<string | null>(null)

  const [leaving, setLeaving] = useState(false)

  const [newMemberName, setNewMemberName] = useState('')
  const [addingMember, setAddingMember] = useState(false)
  const [removingMemberId, setRemovingMemberId] = useState<string | null>(null)
  const [memberError, setMemberError] = useState<string | null>(null)

  const [editingSplitMode, setEditingSplitMode] = useState(false)
  const [splitModeDraft, setSplitModeDraft] = useState<
    'equal' | 'percentage'
  >(group.split_mode)
  const [pctDrafts, setPctDrafts] = useState<Record<string, string>>({})
  const [savingSplitMode, setSavingSplitMode] = useState(false)

  const isCreator = user?.id === group.created_by
  const me = members.find((m) => m.user_id === user?.id)
  const isTwoPerson = members.length === 2

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const { data, error: fetchError } = await supabase
      .from('group_members')
      .select('*')
      .eq('group_id', group.id)
      .order('joined_at')
    if (fetchError) {
      setError(fetchError.message)
      setLoading(false)
      return
    }
    setMembers((data ?? []).map(toMember))
    setLoading(false)
  }, [group.id])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (me) setDisplayNameDraft(me.display_name)
  }, [me])

  async function handleSaveGroupName(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const trimmed = groupNameDraft.trim()
    if (!trimmed || trimmed === group.name) {
      setEditingGroupName(false)
      setGroupNameDraft(group.name)
      return
    }
    setSavingGroupName(true)
    const { data, error: updateError } = await supabase
      .from('groups')
      .update({ name: trimmed })
      .eq('id', group.id)
      .select()
      .single()
    setSavingGroupName(false)
    if (updateError || !data) {
      setError(updateError?.message ?? 'Could not save group name')
      return
    }
    onGroupUpdated(data)
    setEditingGroupName(false)
    showToast('Group renamed')
  }

  async function handleSaveDisplayName(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!me) return
    const trimmed = displayNameDraft.trim()
    if (!trimmed || trimmed === me.display_name) {
      setEditingDisplayName(false)
      setDisplayNameDraft(me.display_name)
      return
    }
    setSavingDisplayName(true)
    const { error: updateError } = await supabase
      .from('group_members')
      .update({ display_name: trimmed })
      .eq('id', me.id)
    setSavingDisplayName(false)
    if (updateError) {
      setError(updateError.message)
      return
    }
    setMembers((prev) =>
      prev.map((m) => (m.id === me.id ? { ...m, display_name: trimmed } : m)),
    )
    setEditingDisplayName(false)
    showToast('Display name updated')
  }

  function cancelEditPassword() {
    setEditingPassword(false)
    setCurrentPasswordDraft('')
    setNewPasswordDraft('')
    setConfirmPasswordDraft('')
    setPasswordError(null)
  }

  async function handleSavePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (newPasswordDraft.length < 6) {
      setPasswordError('New password must be at least 6 characters')
      return
    }
    if (newPasswordDraft !== confirmPasswordDraft) {
      setPasswordError("New passwords don't match")
      return
    }
    if (newPasswordDraft === currentPasswordDraft) {
      setPasswordError('New password must be different from the current one')
      return
    }

    setSavingPassword(true)
    setPasswordError(null)

    const { error: updateError, currentPasswordInvalid } =
      await updatePassword(currentPasswordDraft, newPasswordDraft)

    setSavingPassword(false)

    if (updateError) {
      setPasswordError(
        currentPasswordInvalid
          ? 'That current password is incorrect'
          : updateError.message,
      )
      return
    }

    cancelEditPassword()
    showToast('Password updated')
  }

  function startEditSplitMode() {
    setSplitModeDraft(group.split_mode)
    // Initial input values: use saved percentages if present, else 50/50.
    const next: Record<string, string> = {}
    for (const m of members) {
      const val = m.split_percentage
      next[m.user_id] =
        val == null || Number.isNaN(val) ? '50' : String(Number(val))
    }
    setPctDrafts(next)
    setEditingSplitMode(true)
  }

  function updatePctDraft(userId: string, val: string) {
    const num = parseFloat(val)
    const other = members.find((m) => m.user_id !== userId)
    setPctDrafts((prev) => {
      const next = { ...prev, [userId]: val }
      if (other && Number.isFinite(num)) {
        // Auto-balance the other side so the pair sums to 100.
        const otherVal = Math.round((100 - num) * 100) / 100
        next[other.user_id] = String(otherVal)
      }
      return next
    })
  }

  async function handleSaveSplitMode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!isCreator || !isTwoPerson) return

    setSavingSplitMode(true)
    setError(null)

    let pctA: number | null = null
    let pctB: number | null = null

    if (splitModeDraft === 'percentage') {
      pctA = parseFloat(pctDrafts[members[0].user_id])
      pctB = parseFloat(pctDrafts[members[1].user_id])
      if (!Number.isFinite(pctA) || !Number.isFinite(pctB)) {
        setError('Enter valid percentages')
        setSavingSplitMode(false)
        return
      }
      if (Math.abs(pctA + pctB - 100) > 0.5) {
        setError('Percentages must sum to 100')
        setSavingSplitMode(false)
        return
      }
    }

    // SECURITY DEFINER RPC: the group_members RLS update policy only lets
    // each user write their own row, so the creator can't update a partner's
    // split_percentage directly. The RPC writes both rows atomically.
    const { data: updatedGroup, error: rpcErr } = await supabase
      .rpc('set_group_split_mode', {
        target_group_id: group.id,
        new_mode: splitModeDraft,
        member_a_user_id:
          splitModeDraft === 'percentage' ? members[0].user_id : null,
        pct_a: splitModeDraft === 'percentage' ? pctA : null,
        member_b_user_id:
          splitModeDraft === 'percentage' ? members[1].user_id : null,
        pct_b: splitModeDraft === 'percentage' ? pctB : null,
      })
      .single()

    if (rpcErr || !updatedGroup) {
      setError(rpcErr?.message ?? 'Could not save split mode')
      setSavingSplitMode(false)
      return
    }

    const nextPercentages: Record<string, number | null> =
      splitModeDraft === 'percentage'
        ? { [members[0].user_id]: pctA, [members[1].user_id]: pctB }
        : Object.fromEntries(members.map((m) => [m.user_id, null]))

    setMembers((prev) =>
      prev.map((m) =>
        m.user_id in nextPercentages
          ? { ...m, split_percentage: nextPercentages[m.user_id] }
          : m,
      ),
    )
    onGroupUpdated(updatedGroup)
    setEditingSplitMode(false)
    setSavingSplitMode(false)
    showToast('Split mode updated')
  }

  async function handleCopyInvite() {
    try {
      await navigator.clipboard.writeText(group.invite_code)
      showToast('Invite code copied')
    } catch {
      showToast('Could not copy — try long-pressing the code')
    }
  }

  /** Adds someone by name who doesn't have an account yet. */
  async function handleAddPlaceholder(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const name = newMemberName.trim()
    if (!name || !user) return
    // Two people with the same name would be impossible to tell apart on an
    // expense.
    if (
      members.some((m) => m.display_name.toLowerCase() === name.toLowerCase())
    ) {
      setMemberError(`There’s already someone called ${name} in this group.`)
      return
    }

    setAddingMember(true)
    setMemberError(null)
    const { data, error: rpcError } = await supabase.rpc(
      'add_placeholder_member',
      { target_group_id: group.id, member_name: name },
    )
    setAddingMember(false)
    if (rpcError || !data) {
      setMemberError(rpcError?.message ?? 'Could not add them')
      return
    }
    setMembers((prev) => [...prev, toMember(data)])
    setNewMemberName('')
    void writeActivity(group.id, user.id, 'member_added', data.id, { name })
    showToast(`${name} added`)
  }

  async function handleRemovePlaceholder(member: GroupMember) {
    if (!user) return
    if (!window.confirm(`Remove ${member.display_name} from this group?`)) return

    setRemovingMemberId(member.id)
    setMemberError(null)
    const { error: rpcError } = await supabase.rpc('remove_placeholder_member', {
      member_id: member.id,
    })
    setRemovingMemberId(null)
    if (rpcError) {
      setMemberError(rpcError.message)
      return
    }
    setMembers((prev) => prev.filter((m) => m.id !== member.id))
    void writeActivity(group.id, user.id, 'member_removed', member.id, {
      name: member.display_name,
    })
    showToast(`${member.display_name} removed`)
  }

  async function handleLeave() {
    // People without accounts can't open the group, so they don't keep it
    // alive once the last account holder has gone.
    const confirmed = window.confirm(
      members.filter((m) => !m.is_placeholder).length <= 1
        ? "You're the last member — leaving will delete this group. Continue?"
        : 'Leave this group?',
    )
    if (!confirmed) return

    setLeaving(true)
    const { error: rpcError } = await supabase.rpc('leave_group', {
      target_group_id: group.id,
    })
    setLeaving(false)
    if (rpcError) {
      setError(rpcError.message)
      return
    }
    showToast('You left the group')
    onLeft()
  }

  return (
    <main className="min-h-screen bg-app pb-16">
      <header className="sticky top-0 z-10 bg-app/85 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
        <div className="max-w-[480px] sm:max-w-[640px] mx-auto px-2 sm:px-4 py-1.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="w-11 h-11 shrink-0 grid place-items-center rounded-full text-ink/75 hover:bg-black/5 hover:text-ink transition"
          >
            <ArrowLeftIcon size={20} />
          </button>
          <div className="flex-1 min-w-0 text-center">
            <h1 className="text-[17px] font-semibold tracking-[-0.01em] text-ink truncate">
              Group settings
            </h1>
          </div>
          {/* Balances the back button so the title stays centred. */}
          <span className="w-11 shrink-0" aria-hidden="true" />
        </div>
      </header>

      <div className="max-w-[480px] sm:max-w-[640px] mx-auto px-4 sm:px-6 pt-3 sm:pt-6 space-y-7">
        {error && (
          <div
            role="alert"
            className="alert-error"
          >
            {error}
          </div>
        )}

        {loading ? (
          <CenteredSpinner label="Loading group" />
        ) : (
          <>
            {/* Group name */}
            <Section title="Group name">
              {editingGroupName ? (
                <form onSubmit={handleSaveGroupName} className="space-y-3">
                  <input
                    type="text"
                    value={groupNameDraft}
                    onChange={(e) => setGroupNameDraft(e.target.value)}
                    autoFocus
                    maxLength={80}
                    className="field"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGroupName(false)
                        setGroupNameDraft(group.name)
                      }}
                      className="btn btn-secondary flex-1"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingGroupName}
                      className="btn btn-primary flex-1"
                    >
                      {savingGroupName ? 'Saving…' : 'Save'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center justify-between gap-3 card rounded-2xl px-4 py-3 min-h-[56px]">
                  <span className="text-ink truncate">{group.name}</span>
                  {isCreator && (
                    <button
                      type="button"
                      onClick={() => setEditingGroupName(true)}
                      className="shrink-0 -mr-2 px-3 min-h-[40px] rounded-full text-sm font-semibold text-brand hover:bg-brand/10 transition"
                    >
                      Edit
                    </button>
                  )}
                </div>
              )}
            </Section>

            {/* Invite code */}
            <Section title="Invite code" hint="Share this code so others can join.">
              <div className="flex items-center justify-between gap-3 card rounded-2xl px-4 py-3 min-h-[56px]">
                <span className="font-mono tabular tracking-widest text-lg text-ink">
                  {group.invite_code}
                </span>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  aria-label="Copy invite code"
                  className="shrink-0 -mr-2 flex items-center gap-1.5 px-3 min-h-[40px] rounded-full text-sm font-semibold text-brand hover:bg-brand/10 transition"
                >
                  <CopyIcon size={16} />
                  Copy
                </button>
              </div>
            </Section>

            {/* My display name */}
            {me && (
              <Section title="My display name">
                {editingDisplayName ? (
                  <form onSubmit={handleSaveDisplayName} className="space-y-3">
                    <input
                      type="text"
                      value={displayNameDraft}
                      onChange={(e) => setDisplayNameDraft(e.target.value)}
                      autoFocus
                      maxLength={60}
                      className="field"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDisplayName(false)
                          setDisplayNameDraft(me.display_name)
                        }}
                        className="btn btn-secondary flex-1"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingDisplayName}
                        className="btn btn-primary flex-1"
                      >
                        {savingDisplayName ? 'Saving…' : 'Save'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-3 card rounded-2xl px-4 py-3 min-h-[56px]">
                    <span className="text-ink truncate">
                      {me.display_name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingDisplayName(true)}
                      className="shrink-0 -mr-2 px-3 min-h-[40px] rounded-full text-sm font-semibold text-brand hover:bg-brand/10 transition"
                    >
                      Edit
                    </button>
                  </div>
                )}
              </Section>
            )}

            {/* Password — account-wide, not group-scoped */}
            {user?.email && (
              <Section
                title="Password"
                hint="Applies to your Nickl account everywhere, not just this group."
              >
                {editingPassword ? (
                  <form onSubmit={handleSavePassword} className="space-y-3">
                    <input
                      type="email"
                      value={user.email}
                      autoComplete="username"
                      readOnly
                      hidden
                    />
                    <div>
                      <label
                        htmlFor="current-password"
                        className="field-label"
                      >
                        Current password
                      </label>
                      <input
                        id="current-password"
                        type="password"
                        autoComplete="current-password"
                        autoFocus
                        required
                        value={currentPasswordDraft}
                        onChange={(e) =>
                          setCurrentPasswordDraft(e.target.value)
                        }
                        className="field"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="new-password"
                        className="field-label"
                      >
                        New password
                      </label>
                      <input
                        id="new-password"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={newPasswordDraft}
                        onChange={(e) => setNewPasswordDraft(e.target.value)}
                        className="field"
                      />
                      <p className="mt-1 text-xs text-muted">
                        At least 6 characters.
                      </p>
                    </div>
                    <div>
                      <label
                        htmlFor="confirm-password"
                        className="field-label"
                      >
                        Confirm new password
                      </label>
                      <input
                        id="confirm-password"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={confirmPasswordDraft}
                        onChange={(e) =>
                          setConfirmPasswordDraft(e.target.value)
                        }
                        className="field"
                      />
                    </div>

                    {passwordError && (
                      <div
                        role="alert"
                        className="alert-error"
                      >
                        {passwordError}
                      </div>
                    )}

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={cancelEditPassword}
                        className="btn btn-secondary flex-1"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingPassword}
                        className="btn btn-primary flex-1"
                      >
                        {savingPassword ? 'Saving…' : 'Update password'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-3 card rounded-2xl px-4 py-3 min-h-[56px]">
                    <span className="text-muted truncate">
                      {user.email}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingPassword(true)}
                      className="shrink-0 -mr-2 px-3 min-h-[40px] rounded-full text-sm font-semibold text-brand hover:bg-brand/10 transition"
                    >
                      Change
                    </button>
                  </div>
                )}
              </Section>
            )}

            {/* Split mode — 2-person groups only */}
            {isTwoPerson && (
              <Section title="Split mode">
                {editingSplitMode ? (
                  <form
                    onSubmit={handleSaveSplitMode}
                    className="space-y-3"
                  >
                    <div className="flex bg-black/[.05] rounded-full p-1">
                      <button
                        type="button"
                        onClick={() => setSplitModeDraft('equal')}
                        className={`flex-1 py-2 text-sm font-semibold rounded-full transition min-h-[40px] ${
                          splitModeDraft === 'equal'
                            ? 'bg-white text-ink shadow-sm'
                            : 'text-muted hover:text-ink'
                        }`}
                      >
                        Equal
                      </button>
                      <button
                        type="button"
                        onClick={() => setSplitModeDraft('percentage')}
                        className={`flex-1 py-2 text-sm font-semibold rounded-full transition min-h-[40px] ${
                          splitModeDraft === 'percentage'
                            ? 'bg-white text-ink shadow-sm'
                            : 'text-muted hover:text-ink'
                        }`}
                      >
                        Custom %
                      </button>
                    </div>

                    {splitModeDraft === 'percentage' && members.length === 2 && (
                      <div className="card rounded-2xl px-4 py-5">
                        <SplitSlider
                          leftName={members[0].display_name}
                          rightName={members[1].display_name}
                          value={parseFloat(
                            pctDrafts[members[0].user_id] ?? '50',
                          )}
                          onChange={(v) =>
                            updatePctDraft(members[0].user_id, String(v))
                          }
                        />
                      </div>
                    )}

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingSplitMode(false)}
                        className="btn btn-secondary flex-1"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingSplitMode}
                        className="btn btn-primary flex-1"
                      >
                        {savingSplitMode ? 'Saving…' : 'Save'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-3 card rounded-2xl px-4 py-3 min-h-[56px]">
                    <span className="text-ink truncate">
                      {group.split_mode === 'percentage'
                        ? members
                            .map((m) => {
                              const pct = m.split_percentage ?? 50
                              return `${m.display_name} ${formatPct(Number(pct))}`
                            })
                            .join(' · ')
                        : 'Equal'}
                    </span>
                    {isCreator && (
                      <button
                        type="button"
                        onClick={startEditSplitMode}
                        className="shrink-0 -mr-2 px-3 min-h-[40px] rounded-full text-sm font-semibold text-brand hover:bg-brand/10 transition"
                      >
                        Edit
                      </button>
                    )}
                  </div>
                )}
                <p className="mt-2 px-1 text-xs text-muted">
                  Individual categories can override this default from the
                  Categories tab.
                </p>
              </Section>
            )}

            {/* Members */}
            <Section
              title={`Members (${members.length})`}
              hint="Someone not on Nickl yet? Add them by name and include them in expenses straight away. When they join with the invite code, they can take over that name along with its expenses and balance."
            >
              <ul className="card rounded-2xl divide-y divide-line overflow-hidden">
                {members.map((m) => (
                  <li
                    key={m.id}
                    className="px-4 py-3 flex items-center gap-3 min-h-[56px]"
                  >
                    <Avatar name={m.display_name} size={32} />
                    <span className="flex-1 min-w-0">
                      <span className="block font-medium text-ink truncate">
                        {m.display_name}
                      </span>
                      {m.is_placeholder && (
                        <span className="block text-xs text-muted">
                          Hasn’t joined yet
                        </span>
                      )}
                    </span>
                    {m.user_id === user?.id && (
                      <span className="text-xs text-muted">You</span>
                    )}
                    {m.is_placeholder && (
                      <button
                        type="button"
                        onClick={() => void handleRemovePlaceholder(m)}
                        disabled={removingMemberId === m.id}
                        aria-label={`Remove ${m.display_name}`}
                        className="-mr-2 w-10 h-10 shrink-0 grid place-items-center rounded-full text-muted hover:text-danger hover:bg-danger/10 disabled:opacity-50 transition"
                      >
                        <TrashIcon size={16} />
                      </button>
                    )}
                  </li>
                ))}
                <li className="p-2.5">
                  <form onSubmit={handleAddPlaceholder} className="flex gap-2">
                    <label htmlFor="new-member-name" className="sr-only">
                      Name of the person to add
                    </label>
                    <input
                      id="new-member-name"
                      type="text"
                      maxLength={60}
                      value={newMemberName}
                      onChange={(e) => {
                        setNewMemberName(e.target.value)
                        setMemberError(null)
                      }}
                      placeholder="Add someone by name"
                      className="field flex-1 min-w-0"
                    />
                    <button
                      type="submit"
                      disabled={addingMember || !newMemberName.trim()}
                      className="btn btn-secondary shrink-0"
                    >
                      <PlusIcon size={17} />
                      {addingMember ? 'Adding…' : 'Add'}
                    </button>
                  </form>
                </li>
              </ul>
              {memberError && (
                <div role="alert" className="alert-error mt-2">
                  {memberError}
                </div>
              )}
            </Section>

            {/* Leave */}
            <div className="pt-2">
              <button
                type="button"
                onClick={handleLeave}
                disabled={leaving}
                className="btn w-full border-danger/30 text-danger hover:bg-danger/5"
              >
                {leaving ? 'Leaving…' : 'Leave group'}
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  )
}

function formatPct(n: number): string {
  // Display integers without a decimal, otherwise one decimal of precision.
  return Number.isInteger(n) ? `${n}%` : `${n.toFixed(1)}%`
}

function Section({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: ReactNode
}) {
  return (
    <section>
      <h2 className="eyebrow mb-2 px-1">
        {title}
      </h2>
      {children}
      {hint && <p className="mt-2 px-1 text-xs text-muted">{hint}</p>}
    </section>
  )
}
