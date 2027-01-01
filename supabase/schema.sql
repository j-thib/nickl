-- ============================================================================
-- Nickl schema
--
-- Apply with: psql "$SUPABASE_DB_URL" -f supabase/schema.sql
-- (or paste into the Supabase SQL editor)
--
-- Idempotent: safe to re-run. Tables use `if not exists`; functions and
-- policies are dropped + recreated.
-- ============================================================================

create extension if not exists pgcrypto;  -- gen_random_uuid()

-- ----------------------------------------------------------------------------
-- Tables
-- ----------------------------------------------------------------------------

create table if not exists public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  invite_code text not null unique,
  created_by  uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  split_mode  text not null default 'equal'
              check (split_mode in ('equal', 'percentage'))
);

-- A member either has an account (`user_id` set) or is a placeholder for
-- someone who hasn't joined yet (`user_id` null). See "Members without
-- accounts" further down for how placeholders are referenced and claimed.
create table if not exists public.group_members (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid not null references public.groups (id) on delete cascade,
  user_id          uuid references auth.users (id) on delete cascade,
  display_name     text not null,
  joined_at        timestamptz not null default now(),
  split_percentage numeric,  -- non-null only when split_mode = 'percentage'
  unique (group_id, user_id)
);

-- Idempotent migrations for existing schemas; no-op on fresh installs.
alter table public.groups
  add column if not exists split_mode text not null default 'equal';

do $$ begin
  alter table public.groups
    add constraint groups_split_mode_check
    check (split_mode in ('equal', 'percentage'));
exception when duplicate_object then null;
end $$;

alter table public.group_members
  add column if not exists split_percentage numeric;

alter table public.group_members
  alter column user_id drop not null;

-- Per-group expense categories. `split_mode = 'custom'` means new expenses in
-- this category start from `split_weights` (a { user_id: percentage } object
-- summing to ~100) instead of the group-wide default.
create table if not exists public.expense_categories (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid not null references public.groups (id) on delete cascade,
  name          text not null,
  color         text not null default '#2F5D50',
  icon          text not null default 'tag',
  split_mode    text not null default 'group'
                check (split_mode in ('group', 'custom')),
  split_weights jsonb,
  sort_order    integer not null default 0,
  created_at    timestamptz not null default now(),
  unique (group_id, name)
);

create table if not exists public.expenses (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  description text not null,
  amount      numeric not null,
  paid_by     uuid not null,  -- a person: auth user id, or a placeholder's group_members.id
  created_by  uuid not null references auth.users (id),
  created_at  timestamptz not null default now(),
  category_id uuid references public.expense_categories (id) on delete set null,
  spent_at    date not null default current_date
);

-- Idempotent migrations for existing schemas; no-op on fresh installs.
-- `spent_at` is added nullable, backfilled from created_at (so historical
-- expenses land on the month they were logged), then tightened.
alter table public.expenses
  add column if not exists category_id uuid
    references public.expense_categories (id) on delete set null;

alter table public.expenses
  add column if not exists spent_at date;

update public.expenses
   set spent_at = (created_at at time zone 'UTC')::date
 where spent_at is null;

alter table public.expenses
  alter column spent_at set default current_date;

alter table public.expenses
  alter column spent_at set not null;

create table if not exists public.expense_splits (
  id           uuid primary key default gen_random_uuid(),
  expense_id   uuid not null references public.expenses (id) on delete cascade,
  user_id      uuid not null,  -- a person, as for expenses.paid_by
  share_amount numeric not null
);

create table if not exists public.payments (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups (id) on delete cascade,
  paid_by     uuid not null,  -- a person, as for expenses.paid_by
  paid_to     uuid not null,
  amount      numeric not null,
  note        text,
  created_by  uuid not null references auth.users (id),
  created_at  timestamptz not null default now()
);

-- The "person" columns above used to be foreign keys to auth.users. A
-- placeholder has no auth user, so those constraints are dropped on existing
-- databases (no-op on fresh installs, which never create them). `created_by`
-- and `activity_log.actor_id` are always real accounts and keep theirs.
alter table public.expenses       drop constraint if exists expenses_paid_by_fkey;
alter table public.expense_splits drop constraint if exists expense_splits_user_id_fkey;
alter table public.payments       drop constraint if exists payments_paid_by_fkey;
alter table public.payments       drop constraint if exists payments_paid_to_fkey;

-- Append-only history of who added, changed or removed what in a group.
-- The client writes one row alongside each change; there are no UPDATE or
-- DELETE policies, so entries can't be rewritten afterwards. `details` holds
-- what the entry needs to be readable on its own (description, amount, a list
-- of field changes) and, for deletions, a snapshot of the removed row so it
-- can be restored.
create table if not exists public.activity_log (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.groups (id) on delete cascade,
  actor_id   uuid not null references auth.users (id),
  action     text not null,
  entity_id  uuid,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Indexes (FKs aren't auto-indexed by Postgres; these matter for our queries)
-- ----------------------------------------------------------------------------

create index if not exists groups_invite_code_idx       on public.groups (invite_code);
create index if not exists group_members_user_id_idx    on public.group_members (user_id);
create index if not exists group_members_group_id_idx   on public.group_members (group_id);
create index if not exists expenses_group_id_idx        on public.expenses (group_id);
create index if not exists expenses_category_id_idx     on public.expenses (category_id);
create index if not exists expenses_group_spent_at_idx  on public.expenses (group_id, spent_at desc);
create index if not exists expense_categories_group_id_idx on public.expense_categories (group_id);
create index if not exists expense_splits_expense_id_idx on public.expense_splits (expense_id);
create index if not exists expense_splits_user_id_idx   on public.expense_splits (user_id);
create index if not exists payments_group_id_idx       on public.payments (group_id);
create index if not exists payments_paid_by_idx        on public.payments (paid_by);
create index if not exists payments_paid_to_idx        on public.payments (paid_to);
create index if not exists activity_log_group_created_idx on public.activity_log (group_id, created_at desc);

-- ----------------------------------------------------------------------------
-- Membership check: SECURITY DEFINER to break the RLS-recursion that would
-- otherwise happen if a SELECT policy on group_members referenced itself.
-- ----------------------------------------------------------------------------

create or replace function public.is_group_member(gid uuid)
returns boolean
language sql
security definer
stable
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.group_members
    where group_id = gid
      and user_id = auth.uid()
  );
$$;

revoke all on function public.is_group_member(uuid) from public;
grant execute on function public.is_group_member(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Row Level Security
-- ----------------------------------------------------------------------------

alter table public.groups             enable row level security;
alter table public.group_members      enable row level security;
alter table public.expense_categories enable row level security;
alter table public.expenses        enable row level security;
alter table public.expense_splits  enable row level security;
alter table public.payments        enable row level security;
alter table public.activity_log    enable row level security;

-- groups ---------------------------------------------------------------------
drop policy if exists groups_select_members  on public.groups;
drop policy if exists groups_insert_self     on public.groups;
drop policy if exists groups_update_creator  on public.groups;
drop policy if exists groups_delete_creator  on public.groups;

-- SELECT also allows `created_by = auth.uid()` so that `INSERT ... RETURNING`
-- works for the create-group flow: at the moment the row is returned, the
-- creator hasn't been inserted into group_members yet, so an is_group_member
-- check would fail and the whole INSERT would be rejected.
create policy groups_select_members on public.groups
  for select using (
    public.is_group_member(id) or created_by = auth.uid()
  );

create policy groups_insert_self on public.groups
  for insert with check (created_by = auth.uid());

create policy groups_update_creator on public.groups
  for update using (created_by = auth.uid())
             with check (created_by = auth.uid());

create policy groups_delete_creator on public.groups
  for delete using (created_by = auth.uid());

-- group_members --------------------------------------------------------------
-- Note: INSERT is intentionally narrow. Self-join via invite code goes
-- through public.join_group_by_invite (SECURITY DEFINER), which bypasses RLS.
drop policy if exists group_members_select_in_group  on public.group_members;
drop policy if exists group_members_insert_creator   on public.group_members;
drop policy if exists group_members_update_self      on public.group_members;
drop policy if exists group_members_delete_self      on public.group_members;

create policy group_members_select_in_group on public.group_members
  for select using (public.is_group_member(group_id));

create policy group_members_insert_creator on public.group_members
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.groups g
      where g.id = group_id and g.created_by = auth.uid()
    )
  );

create policy group_members_update_self on public.group_members
  for update
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

create policy group_members_delete_self on public.group_members
  for delete using (user_id = auth.uid());

-- expense_categories ---------------------------------------------------------
-- Categories are shared group config: any member can read, add, rename, or
-- remove them. Deleting one leaves its expenses in place (category_id is set
-- to null by the FK), so they show up as uncategorized rather than vanishing.
drop policy if exists expense_categories_select_in_group on public.expense_categories;
drop policy if exists expense_categories_insert_in_group on public.expense_categories;
drop policy if exists expense_categories_update_in_group on public.expense_categories;
drop policy if exists expense_categories_delete_in_group on public.expense_categories;

create policy expense_categories_select_in_group on public.expense_categories
  for select using (public.is_group_member(group_id));

create policy expense_categories_insert_in_group on public.expense_categories
  for insert with check (public.is_group_member(group_id));

create policy expense_categories_update_in_group on public.expense_categories
  for update
    using (public.is_group_member(group_id))
    with check (public.is_group_member(group_id));

create policy expense_categories_delete_in_group on public.expense_categories
  for delete using (public.is_group_member(group_id));

-- expenses -------------------------------------------------------------------
drop policy if exists expenses_select_in_group  on public.expenses;
drop policy if exists expenses_insert_in_group  on public.expenses;
drop policy if exists expenses_update_creator   on public.expenses;
drop policy if exists expenses_delete_creator   on public.expenses;

create policy expenses_select_in_group on public.expenses
  for select using (public.is_group_member(group_id));

create policy expenses_insert_in_group on public.expenses
  for insert with check (
    public.is_group_member(group_id)
    and created_by = auth.uid()
  );

create policy expenses_update_creator on public.expenses
  for update
    using (created_by = auth.uid() and public.is_group_member(group_id))
    with check (created_by = auth.uid() and public.is_group_member(group_id));

create policy expenses_delete_creator on public.expenses
  for delete using (created_by = auth.uid());

-- expense_splits -------------------------------------------------------------
drop policy if exists expense_splits_select_in_group  on public.expense_splits;
drop policy if exists expense_splits_insert_in_group  on public.expense_splits;
drop policy if exists expense_splits_update_in_group  on public.expense_splits;
drop policy if exists expense_splits_delete_in_group  on public.expense_splits;

create policy expense_splits_select_in_group on public.expense_splits
  for select using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_id and public.is_group_member(e.group_id)
    )
  );

create policy expense_splits_insert_in_group on public.expense_splits
  for insert with check (
    exists (
      select 1 from public.expenses e
      where e.id = expense_id and public.is_group_member(e.group_id)
    )
  );

create policy expense_splits_update_in_group on public.expense_splits
  for update
    using (
      exists (
        select 1 from public.expenses e
        where e.id = expense_id and public.is_group_member(e.group_id)
      )
    )
    with check (
      exists (
        select 1 from public.expenses e
        where e.id = expense_id and public.is_group_member(e.group_id)
      )
    );

create policy expense_splits_delete_in_group on public.expense_splits
  for delete using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_id and public.is_group_member(e.group_id)
    )
  );

-- payments -------------------------------------------------------------------
drop policy if exists payments_select_in_group  on public.payments;
drop policy if exists payments_insert_in_group  on public.payments;
drop policy if exists payments_update_creator   on public.payments;
drop policy if exists payments_delete_creator   on public.payments;

create policy payments_select_in_group on public.payments
  for select using (public.is_group_member(group_id));

create policy payments_insert_in_group on public.payments
  for insert with check (
    public.is_group_member(group_id)
    and created_by = auth.uid()
  );

create policy payments_update_creator on public.payments
  for update
    using (created_by = auth.uid() and public.is_group_member(group_id))
    with check (created_by = auth.uid() and public.is_group_member(group_id));

create policy payments_delete_creator on public.payments
  for delete using (created_by = auth.uid());

-- activity_log ---------------------------------------------------------------
-- Readable by the whole group; writable only as yourself. Deliberately no
-- UPDATE or DELETE policy: the log is append-only.
drop policy if exists activity_log_select_in_group on public.activity_log;
drop policy if exists activity_log_insert_self     on public.activity_log;

create policy activity_log_select_in_group on public.activity_log
  for select using (public.is_group_member(group_id));

create policy activity_log_insert_self on public.activity_log
  for insert with check (
    public.is_group_member(group_id)
    and actor_id = auth.uid()
  );

-- ----------------------------------------------------------------------------
-- Join-by-invite RPC.
-- Non-members cannot SELECT a group via RLS, so the join flow must go
-- through this SECURITY DEFINER function which performs the lookup and the
-- group_members insert as the table owner.
-- ----------------------------------------------------------------------------

create or replace function public.join_group_by_invite(
  invite text,
  member_display_name text default null
)
returns public.groups
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_group  public.groups;
  uid           uuid := auth.uid();
  effective_name text;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select * into target_group from public.groups where invite_code = invite;
  if not found then
    raise exception 'invalid invite code' using errcode = 'P0002';
  end if;

  effective_name := coalesce(
    nullif(trim(member_display_name), ''),
    (select email from auth.users where id = uid),
    'Member'
  );

  insert into public.group_members (group_id, user_id, display_name)
  values (target_group.id, uid, effective_name)
  on conflict (group_id, user_id) do nothing;

  return target_group;
end;
$$;

revoke all on function public.join_group_by_invite(text, text) from public;
grant execute on function public.join_group_by_invite(text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- Leave-group RPC.
-- Needed as SECURITY DEFINER because the last-remaining member of a group
-- may not be its creator, so the groups_delete_creator RLS policy would
-- block them from cleaning up the orphan group. This function deletes the
-- caller's membership, then drops the group iff no members with accounts
-- remain — placeholders alone can't open a group, so they don't keep it.
-- ----------------------------------------------------------------------------

create or replace function public.leave_group(target_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  remaining int;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  delete from public.group_members
  where group_id = target_group_id and user_id = uid;

  if not found then
    raise exception 'not a member of this group' using errcode = 'P0002';
  end if;

  select count(*) into remaining
  from public.group_members
  where group_id = target_group_id
    and user_id is not null;

  if remaining = 0 then
    delete from public.groups where id = target_group_id;
  end if;
end;
$$;

revoke all on function public.leave_group(uuid) from public;
grant execute on function public.leave_group(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Set-group-split-mode RPC.
-- The group_members UPDATE policy only permits a row owner to update their
-- own row, so the creator cannot write a partner's split_percentage from the
-- client. This SECURITY DEFINER function lets the creator set both members'
-- percentages atomically. Members are addressed by person id: the auth user
-- id, or for a placeholder its group_members.id. For 'equal' mode, all members' split_percentage are
-- cleared.
-- ----------------------------------------------------------------------------

create or replace function public.set_group_split_mode(
  target_group_id uuid,
  new_mode text,
  member_a_user_id uuid default null,
  pct_a numeric default null,
  member_b_user_id uuid default null,
  pct_b numeric default null
)
returns public.groups
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  updated_group public.groups;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if new_mode not in ('equal', 'percentage') then
    raise exception 'invalid split mode: %', new_mode using errcode = '22023';
  end if;

  -- Only the group creator can change the split configuration.
  perform 1 from public.groups
  where id = target_group_id and created_by = uid;
  if not found then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if new_mode = 'percentage' then
    if member_a_user_id is null or member_b_user_id is null
       or pct_a is null or pct_b is null then
      raise exception 'percentage mode requires both members and percentages'
        using errcode = '22023';
    end if;
    if member_a_user_id = member_b_user_id then
      raise exception 'members must be distinct' using errcode = '22023';
    end if;
    if abs((pct_a + pct_b) - 100) > 0.5 then
      raise exception 'percentages must sum to 100' using errcode = '22023';
    end if;

    update public.groups
       set split_mode = 'percentage'
     where id = target_group_id
    returning * into updated_group;

    update public.group_members
       set split_percentage = pct_a
     where group_id = target_group_id
       and coalesce(user_id, id) = member_a_user_id;

    update public.group_members
       set split_percentage = pct_b
     where group_id = target_group_id
       and coalesce(user_id, id) = member_b_user_id;
  else
    update public.groups
       set split_mode = 'equal'
     where id = target_group_id
    returning * into updated_group;

    update public.group_members
       set split_percentage = null
     where group_id = target_group_id;
  end if;

  return updated_group;
end;
$$;

revoke all on function public.set_group_split_mode(uuid, text, uuid, numeric, uuid, numeric) from public;
grant execute on function public.set_group_split_mode(uuid, text, uuid, numeric, uuid, numeric) to authenticated;

-- ----------------------------------------------------------------------------
-- Members without accounts ("placeholders").
--
-- A placeholder is a group_members row whose user_id is null: a name the
-- group can already put on expenses before that person signs up. Wherever a
-- person is referenced — expenses.paid_by, expense_splits.user_id,
-- payments.paid_by / paid_to, and the keys of
-- expense_categories.split_weights — a placeholder is identified by its
-- group_members.id in place of an auth user id.
--
-- RLS gives clients no way to write a row with a null user_id, so everything
-- here goes through SECURITY DEFINER functions:
--   add_placeholder_member      any member adds a name
--   remove_placeholder_member   any member removes one that isn't in use
--   preview_invite              what someone holding an invite code sees
--   claim_placeholder_member    join the group by taking over a placeholder
-- ----------------------------------------------------------------------------

create or replace function public.add_placeholder_member(
  target_group_id uuid,
  member_name text
)
returns public.group_members
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  clean_name text := nullif(trim(member_name), '');
  new_member public.group_members;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not public.is_group_member(target_group_id) then
    raise exception 'not a member of this group' using errcode = '42501';
  end if;
  if clean_name is null then
    raise exception 'A name is required.' using errcode = '22023';
  end if;
  if length(clean_name) > 60 then
    raise exception 'That name is too long.' using errcode = '22023';
  end if;

  insert into public.group_members (group_id, user_id, display_name)
  values (target_group_id, null, clean_name)
  returning * into new_member;

  return new_member;
end;
$$;

revoke all on function public.add_placeholder_member(uuid, text) from public;
grant execute on function public.add_placeholder_member(uuid, text) to authenticated;

-- Only a placeholder nothing refers to can be removed; otherwise expenses
-- would be left pointing at nobody and balances would stop adding up.
create or replace function public.remove_placeholder_member(member_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target public.group_members;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select * into target
  from public.group_members
  where id = member_id and user_id is null;
  if not found then
    raise exception 'That person is no longer a placeholder.' using errcode = 'P0002';
  end if;
  if not public.is_group_member(target.group_id) then
    raise exception 'not a member of this group' using errcode = '42501';
  end if;

  if exists (
       select 1 from public.expenses
       where group_id = target.group_id and paid_by = member_id
     )
     or exists (
       select 1
       from public.expense_splits s
       join public.expenses e on e.id = s.expense_id
       where e.group_id = target.group_id and s.user_id = member_id
     )
     or exists (
       select 1 from public.payments
       where group_id = target.group_id
         and (paid_by = member_id or paid_to = member_id)
     )
  then
    raise exception 'They''re on existing expenses or payments, so they can''t be removed.'
      using errcode = 'P0001';
  end if;

  update public.expense_categories
     set split_weights = split_weights - member_id::text
   where group_id = target.group_id
     and split_weights ? member_id::text;

  delete from public.group_members where id = member_id;
end;
$$;

revoke all on function public.remove_placeholder_member(uuid) from public;
grant execute on function public.remove_placeholder_member(uuid) to authenticated;

-- What the join screen shows before joining: the group's name and any
-- placeholders the newcomer might be. Anyone holding the code could join and
-- read all of this anyway, so it exposes nothing new.
create or replace function public.preview_invite(invite text)
returns jsonb
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  target_group public.groups;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select * into target_group from public.groups where invite_code = invite;
  if not found then
    raise exception 'invalid invite code' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'group_name', target_group.name,
    'already_member', public.is_group_member(target_group.id),
    'placeholders', coalesce(
      (
        select jsonb_agg(
                 jsonb_build_object('id', m.id, 'display_name', m.display_name)
                 order by m.joined_at, m.id
               )
        from public.group_members m
        where m.group_id = target_group.id and m.user_id is null
      ),
      '[]'::jsonb
    )
  );
end;
$$;

revoke all on function public.preview_invite(text) from public;
grant execute on function public.preview_invite(text) to authenticated;

-- Join a group as one of its placeholders. The placeholder's row becomes the
-- caller's membership, and every reference to the placeholder is repointed at
-- the caller's account, so their history and balance carry over intact.
create or replace function public.claim_placeholder_member(
  invite text,
  member_id uuid
)
returns public.groups
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_group public.groups;
  uid          uuid := auth.uid();
  locked_id    uuid;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select * into target_group from public.groups where invite_code = invite;
  if not found then
    raise exception 'invalid invite code' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.group_members
    where group_id = target_group.id and user_id = uid
  ) then
    raise exception 'You''re already a member of this group.' using errcode = 'P0001';
  end if;

  -- Row lock, so two people can't take over the same placeholder at once.
  select id into locked_id
  from public.group_members
  where id = member_id and group_id = target_group.id and user_id is null
  for update;
  if not found then
    raise exception 'That name has already been taken over or removed.'
      using errcode = 'P0002';
  end if;

  update public.group_members set user_id = uid where id = member_id;

  update public.expenses
     set paid_by = uid
   where group_id = target_group.id and paid_by = member_id;

  update public.expense_splits s
     set user_id = uid
    from public.expenses e
   where e.id = s.expense_id
     and e.group_id = target_group.id
     and s.user_id = member_id;

  update public.payments
     set paid_by = uid
   where group_id = target_group.id and paid_by = member_id;

  update public.payments
     set paid_to = uid
   where group_id = target_group.id and paid_to = member_id;

  update public.expense_categories
     set split_weights = (split_weights - member_id::text)
                         || jsonb_build_object(uid::text, split_weights -> member_id::text)
   where group_id = target_group.id
     and split_weights ? member_id::text;

  -- Deleted rows kept in the activity log for Restore still name the
  -- placeholder; repoint those too so a later restore lands on the account.
  update public.activity_log
     set details = replace(details::text, member_id::text, uid::text)::jsonb
   where group_id = target_group.id
     and details::text like '%' || member_id::text || '%';

  return target_group;
end;
$$;

revoke all on function public.claim_placeholder_member(text, uuid) from public;
grant execute on function public.claim_placeholder_member(text, uuid) to authenticated;
