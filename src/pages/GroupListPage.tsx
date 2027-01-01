import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { supabase } from '../lib/supabase'
import Sheet from '../components/Sheet'
import { CenteredSpinner } from '../components/Spinner'
import { NicklWordmark } from '../components/Wordmark'
import InstallBanner from '../components/InstallBanner'
import Avatar from '../components/Avatar'
import EmptyState from '../components/EmptyState'
import {
  ChevronRightIcon,
  KeyIcon,
  PlusIcon,
  UsersIcon,
} from '../components/Icon'
import { writeActivity } from '../lib/activityLog'
import type { InvitePreview } from '../lib/members'
import type { Group } from '../lib/database.types'

type SheetMode = null | 'new' | 'join'
type PendingMembership = { group: Group; action: 'join' | 'create' }

// Omits ambiguous chars (0/O, 1/I/L) so codes are easier to share verbally.
const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

function generateInviteCode(): string {
  const out = new Array(6)
  for (let i = 0; i < 6; i++) {
    out[i] = INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)]
  }
  return out.join('')
}

function getDefaultDisplayName(user: User): string {
  const metaName = user.user_metadata?.display_name
  if (typeof metaName === 'string' && metaName.trim()) {
    return metaName.trim()
  }
  const email = user.email ?? ''
  const at = email.indexOf('@')
  return at > 0 ? email.slice(0, at) : email
}

const COLUMN = 'max-w-[480px] sm:max-w-[720px] lg:max-w-[1040px] mx-auto'

type GroupListPageProps = {
  onSelectGroup: (group: Group) => void
}

export default function GroupListPage({ onSelectGroup }: GroupListPageProps) {
  const { user, signOut } = useAuth()
  const { show: showToast } = useToast()
  const [groups, setGroups] = useState<Group[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sheet, setSheet] = useState<SheetMode>(null)
  const [pendingMembership, setPendingMembership] =
    useState<PendingMembership | null>(null)

  const loadGroups = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError(null)

    const { data, error: fetchError } = await supabase
      .from('group_members')
      .select('group:groups(*)')
      .eq('user_id', user.id)

    if (fetchError) {
      setError(fetchError.message)
      setGroups([])
      setLoading(false)
      return
    }

    const rows = (data ?? [])
      .map((row) => row.group)
      .filter((g): g is Group => g !== null)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))

    setGroups(rows)
    setLoading(false)
  }, [user])

  useEffect(() => {
    void loadGroups()
  }, [loadGroups])

  function handleCreated(group: Group) {
    setSheet(null)
    setGroups((prev) =>
      prev.some((g) => g.id === group.id) ? prev : [group, ...prev],
    )
    showToast('Group created')
    setPendingMembership({ group, action: 'create' })
  }

  function handleJoined(group: Group, tookOverName = false) {
    setSheet(null)
    setGroups((prev) =>
      prev.some((g) => g.id === group.id) ? prev : [group, ...prev],
    )
    showToast('Joined group')
    // Someone who took over a name the group already uses has chosen what
    // to be called; everyone else is asked.
    if (tookOverName) onSelectGroup(group)
    else setPendingMembership({ group, action: 'join' })
  }

  function finishMembership(group: Group) {
    setPendingMembership(null)
    onSelectGroup(group)
  }

  return (
    <main className="min-h-screen bg-app pb-16">
      <header className="sticky top-0 z-10 bg-app/85 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
        <div className={`${COLUMN} px-4 sm:px-6 py-3 flex items-center justify-between`}>
          <NicklWordmark size={26} />
          <button
            type="button"
            onClick={() => signOut()}
            className="text-sm font-medium text-muted hover:text-ink hover:bg-black/5 rounded-full px-3.5 min-h-[44px] transition"
          >
            Sign out
          </button>
        </div>
      </header>

      <div className={`${COLUMN} px-4 sm:px-6 pt-4 sm:pt-8`}>
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="font-display text-[32px] sm:text-[38px] leading-none tracking-[-0.01em] text-ink">
              Your groups
            </h1>
            {!loading && groups.length > 0 && (
              <p className="mt-2 text-sm text-muted">
                {groups.length} group{groups.length === 1 ? '' : 's'} · pick one
                to see who owes what.
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSheet('new')}
              className="btn btn-primary flex-1 sm:flex-none"
            >
              <PlusIcon size={18} strokeWidth={2.2} /> New group
            </button>
            <button
              type="button"
              onClick={() => setSheet('join')}
              className="btn btn-secondary flex-1 sm:flex-none"
            >
              <KeyIcon size={17} /> Join group
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="alert-error mb-4">
            {error}
          </div>
        )}

        {loading ? (
          <CenteredSpinner label="Loading groups" />
        ) : groups.length === 0 ? (
          <div className="card rounded-3xl">
            <EmptyState
              icon={UsersIcon}
              title="No groups yet"
              body="Start one, or join an existing group with an invite code."
            />
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {groups.map((group, i) => (
              <li
                key={group.id}
                className="animate-rise-in"
                style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
              >
                <button
                  type="button"
                  onClick={() => onSelectGroup(group)}
                  className="group w-full h-full flex items-center gap-3.5 text-left card rounded-2xl p-4 transition hover:shadow-raised hover:-translate-y-px hover:border-black/10 active:translate-y-0"
                >
                  <Avatar name={group.name} size={46} tile />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15.5px] font-semibold text-ink truncate">
                      {group.name}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">
                      Invite code{' '}
                      <span className="font-mono tabular tracking-wider text-ink/80">
                        {group.invite_code}
                      </span>
                    </span>
                  </span>
                  <ChevronRightIcon
                    size={18}
                    className="shrink-0 text-muted/70 transition group-hover:text-ink group-hover:translate-x-0.5"
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {sheet === 'new' && (
        <NewGroupSheet
          onClose={() => setSheet(null)}
          onCreated={handleCreated}
        />
      )}

      {sheet === 'join' && (
        <JoinGroupSheet
          onClose={() => setSheet(null)}
          onJoined={handleJoined}
        />
      )}

      {pendingMembership && (
        <DisplayNameSheet
          group={pendingMembership.group}
          action={pendingMembership.action}
          onDone={finishMembership}
        />
      )}

      <InstallBanner />
    </main>
  )
}

function NewGroupSheet({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (group: Group) => void
}) {
  const { user } = useAuth()
  const [name, setName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!user) return
    const trimmed = name.trim()
    if (!trimmed) return

    setSubmitting(true)
    setError(null)

    const inviteCode = generateInviteCode()

    const { data: group, error: insertGroupError } = await supabase
      .from('groups')
      .insert({
        name: trimmed,
        invite_code: inviteCode,
        created_by: user.id,
      })
      .select()
      .single()

    if (insertGroupError || !group) {
      setError(insertGroupError?.message ?? 'Could not create group')
      setSubmitting(false)
      return
    }

    const { error: memberError } = await supabase
      .from('group_members')
      .insert({
        group_id: group.id,
        user_id: user.id,
        display_name: getDefaultDisplayName(user),
      })

    if (memberError) {
      await supabase.from('groups').delete().eq('id', group.id)
      setError(memberError.message)
      setSubmitting(false)
      return
    }

    setSubmitting(false)
    onCreated(group)
  }

  return (
    <Sheet title="New group" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="group-name"
            className="field-label"
          >
            Group name
          </label>
          <input
            id="group-name"
            type="text"
            autoFocus
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Roomies, Tahoe trip, …"
            className="field"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="alert-error"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !name.trim()}
          className="btn btn-primary w-full"
        >
          {submitting ? 'Creating…' : 'Create group'}
        </button>
      </form>
    </Sheet>
  )
}

function JoinGroupSheet({
  onClose,
  onJoined,
}: {
  onClose: () => void
  onJoined: (group: Group, tookOverName?: boolean) => void
}) {
  const { user } = useAuth()
  const [code, setCode] = useState('')
  // Set once the code turns out to belong to a group with people added by
  // name: the second step asks whether the newcomer is one of them.
  const [preview, setPreview] = useState<InvitePreview | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const trimmed = code.trim().toUpperCase()
    if (!trimmed) return

    setSubmitting(true)
    setError(null)

    // Look before joining. If this fails — a wrong code, or a database that
    // predates this function — fall through to a plain join, which reports
    // a wrong code itself.
    const { data: previewData } = await supabase.rpc('preview_invite', {
      invite: trimmed,
    })
    const found = previewData as unknown as InvitePreview | null
    if (found && !found.already_member && found.placeholders.length > 0) {
      setPreview(found)
      setSubmitting(false)
      return
    }

    await joinAsNewMember()
  }

  async function joinAsNewMember() {
    setSubmitting(true)
    setError(null)

    const { data, error: rpcError } = await supabase.rpc(
      'join_group_by_invite',
      {
        invite: code.trim().toUpperCase(),
        member_display_name: user ? getDefaultDisplayName(user) : null,
      },
    )

    if (rpcError || !data) {
      setError(rpcError?.message ?? 'Could not join group')
      setSubmitting(false)
      return
    }

    setSubmitting(false)
    onJoined(data as Group)
  }

  /** Joins by taking over a name the group has already been using. */
  async function joinAs(placeholder: InvitePreview['placeholders'][number]) {
    setSubmitting(true)
    setError(null)

    const { data, error: rpcError } = await supabase.rpc(
      'claim_placeholder_member',
      { invite: code.trim().toUpperCase(), member_id: placeholder.id },
    )
    if (rpcError || !data) {
      setError(rpcError?.message ?? 'Could not join group')
      setSubmitting(false)
      return
    }

    if (user) {
      void writeActivity(data.id, user.id, 'member_claimed', placeholder.id, {
        name: placeholder.display_name,
      })
    }
    setSubmitting(false)
    onJoined(data as Group, true)
  }

  if (preview) {
    return (
      <Sheet title={`Join ${preview.group_name}`} onClose={onClose}>
        <div className="space-y-4">
          <p className="text-sm text-muted">
            This group has already added{' '}
            {preview.placeholders.length === 1 ? 'someone' : 'some people'} by
            name. If that’s you, pick your name to take over its expenses and
            balance.
          </p>

          <ul className="card rounded-2xl divide-y divide-line overflow-hidden">
            {preview.placeholders.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => void joinAs(p)}
                  disabled={submitting}
                  className="w-full flex items-center gap-3 px-4 py-3 min-h-[56px] text-left transition-colors hover:bg-black/[.03] disabled:opacity-60 -outline-offset-2"
                >
                  <Avatar name={p.display_name} size={32} />
                  <span className="flex-1 min-w-0 truncate text-ink">
                    I’m <b className="font-semibold">{p.display_name}</b>
                  </span>
                  <ChevronRightIcon size={18} className="shrink-0 text-muted" />
                </button>
              </li>
            ))}
          </ul>

          {error && (
            <div role="alert" className="alert-error">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={() => void joinAsNewMember()}
            disabled={submitting}
            className="btn btn-secondary w-full"
          >
            {submitting ? 'Joining…' : 'I’m someone new'}
          </button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet title="Join a group" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="invite-code"
            className="field-label"
          >
            Invite code
          </label>
          <input
            id="invite-code"
            type="text"
            autoFocus
            required
            maxLength={12}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ABCD23"
            className="field font-mono tracking-widest text-center uppercase"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="alert-error"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !code.trim()}
          className="btn btn-primary w-full"
        >
          {submitting ? 'Joining…' : 'Join group'}
        </button>
      </form>
    </Sheet>
  )
}

function DisplayNameSheet({
  group,
  action,
  onDone,
}: {
  group: Group
  action: 'join' | 'create'
  onDone: (group: Group) => void
}) {
  const { user } = useAuth()
  const [name, setName] = useState(user ? getDefaultDisplayName(user) : '')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const title =
    action === 'join'
      ? 'What should people call you in this group?'
      : 'What should people call you?'
  const buttonLabel = action === 'join' ? 'Join' : 'Continue'

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!user) return
    const trimmed = name.trim()
    if (!trimmed) return

    setSubmitting(true)
    setError(null)

    const { error: updateError } = await supabase
      .from('group_members')
      .update({ display_name: trimmed })
      .eq('group_id', group.id)
      .eq('user_id', user.id)

    if (updateError) {
      setError(updateError.message)
      setSubmitting(false)
      return
    }

    await supabase.auth.updateUser({ data: { display_name: trimmed } })

    setSubmitting(false)
    onDone(group)
  }

  return (
    <Sheet title={title} onClose={() => onDone(group)}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="display-name"
            className="field-label"
          >
            Your name
          </label>
          <input
            id="display-name"
            type="text"
            autoFocus
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="field"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="alert-error"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !name.trim()}
          className="btn btn-primary w-full"
        >
          {submitting ? 'Saving…' : buttonLabel}
        </button>
      </form>
    </Sheet>
  )
}
