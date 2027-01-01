// Runs schema.sql in a real Postgres engine (PGlite: Postgres compiled to
// WebAssembly, in memory) and exercises it through row-level security as
// different users.
//
// What this is not: Supabase. The `auth` schema, `auth.uid()` and the
// `authenticated` role are minimal stand-ins set up below, so this checks the
// SQL and the policies, not Supabase's own behaviour around them.
//
// The tests share one database and build on each other, in order.

import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8')
    // gen_random_uuid() is built in; the extension isn't bundled with PGlite.
    .replace(/create extension if not exists pgcrypto;.*\n/, '')

const SCHEMA = read('./schema.sql')
// The schema as it stood before activity_log and placeholder members, i.e.
// what an existing deployment is migrating from.
const PREVIOUS = read('./test/schema-2026-12.sql')

const uuid = (n: number) => `00000000-0000-0000-0000-00000000000${n}`
const [SAM, RILEY, ALEX, EVE] = [1, 2, 3, 4].map(uuid)

const AUTH_STANDIN = `
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create role authenticated;
  grant usage on schema public, auth to authenticated;
  alter default privileges in schema public grant all on tables to authenticated;
  insert into auth.users
  values ('${SAM}', 'sam@example.test'), ('${RILEY}', 'riley@example.test'),
         ('${ALEX}', 'alex@example.test'), ('${EVE}', 'eve@example.test');
`

const PERSON_TABLES = `('expenses','expense_splits','payments','group_members')`
const FOREIGN_KEYS = `
  select conname from pg_constraint
  where contype = 'f' and conrelid::regclass::text in ${PERSON_TABLES}
  order by 1`

let db: PGlite

/** Runs a query as the table owner, bypassing RLS — for setup and inspection. */
async function admin<T = Record<string, unknown>>(sql: string): Promise<T[]> {
  return (await db.query<T>(sql)).rows
}

/** Runs a query the way a signed-in user's request would. */
async function as<T = Record<string, unknown>>(
  userId: string,
  sql: string,
): Promise<T[]> {
  await db.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub', '${userId}', false);`,
  )
  try {
    return (await db.query<T>(sql)).rows
  } finally {
    await db.exec(
      `reset role; select set_config('request.jwt.claim.sub', '', false);`,
    )
  }
}

// Ids filled in as the tests go.
let group = ''
let legacyExpense = ''
let alexPlaceholder = ''
let jordanPlaceholder = ''
let cabinExpense = ''

beforeAll(async () => {
  db = new PGlite()
  await db.exec(AUTH_STANDIN)
})

describe('migrating an existing database', () => {
  it('starts from the previous schema with data in it', async () => {
    await db.exec(PREVIOUS)
    ;[{ id: group }] = await as<{ id: string }>(
      SAM,
      `insert into groups (name, invite_code, created_by)
       values ('House', 'HOUSE1', '${SAM}') returning id`,
    )
    await as(
      SAM,
      `insert into group_members (group_id, user_id, display_name)
       values ('${group}', '${SAM}', 'Sam')`,
    )
    await as(RILEY, `select join_group_by_invite('HOUSE1', 'Riley')`)
    ;[{ id: legacyExpense }] = await as<{ id: string }>(
      SAM,
      `insert into expenses (group_id, description, amount, paid_by, created_by)
       values ('${group}', 'Rent', 100, '${SAM}', '${SAM}') returning id`,
    )
    await as(
      SAM,
      `insert into expense_splits (expense_id, user_id, share_amount)
       values ('${legacyExpense}', '${SAM}', 50), ('${legacyExpense}', '${RILEY}', 50)`,
    )
  })

  it('applies cleanly on top, twice', async () => {
    await db.exec(SCHEMA)
    await db.exec(SCHEMA)
  })

  it('keeps the existing data', async () => {
    const [{ n }] = await admin<{ n: number }>(
      `select count(*)::int n from expense_splits`,
    )
    expect(n).toBe(2)
  })

  it('drops the foreign keys on people, and only those', async () => {
    const names = (await admin<{ conname: string }>(FOREIGN_KEYS)).map(
      (r) => r.conname,
    )
    expect(names).toEqual([
      'expense_splits_expense_id_fkey',
      'expenses_category_id_fkey',
      'expenses_created_by_fkey',
      'expenses_group_id_fkey',
      'group_members_group_id_fkey',
      'group_members_user_id_fkey',
      'payments_created_by_fkey',
      'payments_group_id_fkey',
    ])
  })

  it('ends up the same as a fresh install', async () => {
    const fresh = new PGlite()
    await fresh.exec(AUTH_STANDIN)
    await fresh.exec(SCHEMA)
    const freshKeys = (await fresh.query(FOREIGN_KEYS)).rows
    expect(freshKeys).toEqual(await admin(FOREIGN_KEYS))
    await fresh.close()
  })
})

describe('activity_log', () => {
  const entry = (actor: string) =>
    `insert into activity_log (group_id, actor_id, action, entity_id, details)
     values ('${group}', '${actor}', 'expense_added', '${legacyExpense}', '{"description":"Rent"}')`

  it('lets a member write an entry as themself', async () => {
    await as(SAM, entry(SAM))
  })

  it('refuses an entry written as someone else', async () => {
    await expect(as(SAM, entry(RILEY))).rejects.toThrow(/row-level security/)
  })

  it('is closed to people outside the group', async () => {
    await expect(as(EVE, entry(EVE))).rejects.toThrow(/row-level security/)
    expect(await as(EVE, `select * from activity_log`)).toEqual([])
  })

  it('can be read by the rest of the group', async () => {
    expect(await as(RILEY, `select action from activity_log`)).toEqual([
      { action: 'expense_added' },
    ])
  })

  it('cannot be edited or deleted', async () => {
    // With no UPDATE or DELETE policy these succeed but touch no rows.
    await as(SAM, `update activity_log set action = 'tampered'`)
    await as(SAM, `delete from activity_log`)
    expect(await admin(`select action from activity_log`)).toEqual([
      { action: 'expense_added' },
    ])
  })
})

describe('members without accounts', () => {
  it('can only be added by a member, through the function', async () => {
    await expect(
      as(EVE, `select add_placeholder_member('${group}', 'Mallory')`),
    ).rejects.toThrow(/not a member/)
    await expect(
      as(SAM, `select add_placeholder_member('${group}', '   ')`),
    ).rejects.toThrow(/name is required/)
    await expect(
      as(
        SAM,
        `insert into group_members (group_id, user_id, display_name)
         values ('${group}', null, 'Sneaky')`,
      ),
    ).rejects.toThrow(/row-level security/)
  })

  it('are added by any member, with the name trimmed', async () => {
    ;[{ id: alexPlaceholder }] = await as<{ id: string }>(
      RILEY,
      `select (add_placeholder_member('${group}', ' Alex ')).id`,
    )
    ;[{ id: jordanPlaceholder }] = await as<{ id: string }>(
      SAM,
      `select (add_placeholder_member('${group}', 'Jordan')).id`,
    )
    expect(
      await admin(
        `select display_name, user_id from group_members where id = '${alexPlaceholder}'`,
      ),
    ).toEqual([{ display_name: 'Alex', user_id: null }])
  })

  it('can pay, owe, be paid, and appear in a category default', async () => {
    ;[{ id: cabinExpense }] = await as<{ id: string }>(
      SAM,
      `insert into expenses (group_id, description, amount, paid_by, created_by)
       values ('${group}', 'Cabin', 90, '${alexPlaceholder}', '${SAM}') returning id`,
    )
    await as(
      SAM,
      `insert into expense_splits (expense_id, user_id, share_amount)
       values ('${cabinExpense}', '${SAM}', 30), ('${cabinExpense}', '${RILEY}', 30),
              ('${cabinExpense}', '${alexPlaceholder}', 30)`,
    )
    await as(
      SAM,
      `insert into payments (group_id, paid_by, paid_to, amount, created_by)
       values ('${group}', '${SAM}', '${alexPlaceholder}', 20, '${SAM}'),
              ('${group}', '${alexPlaceholder}', '${RILEY}', 5, '${SAM}')`,
    )
    await as(
      SAM,
      `insert into expense_categories (group_id, name, split_mode, split_weights)
       values ('${group}', 'Trips', 'custom', jsonb_build_object(
         '${SAM}', 50, '${alexPlaceholder}', 30, '${jordanPlaceholder}', 20))`,
    )
    // A deleted expense kept in the log for Restore, naming the placeholder.
    await as(
      SAM,
      `insert into activity_log (group_id, actor_id, action, details)
       values ('${group}', '${SAM}', 'expense_deleted', jsonb_build_object(
         'expense', jsonb_build_object('paid_by', '${alexPlaceholder}')))`,
    )
  })

  it('cannot be removed while anything refers to them', async () => {
    await expect(
      as(SAM, `select remove_placeholder_member('${alexPlaceholder}')`),
    ).rejects.toThrow(/existing expenses or payments/)
  })

  it('cannot be removed by outsiders, and real members never this way', async () => {
    await expect(
      as(EVE, `select remove_placeholder_member('${jordanPlaceholder}')`),
    ).rejects.toThrow(/not a member/)
    const [{ id: rileyRow }] = await admin<{ id: string }>(
      `select id from group_members where user_id = '${RILEY}'`,
    )
    await expect(
      as(SAM, `select remove_placeholder_member('${rileyRow}')`),
    ).rejects.toThrow(/no longer a placeholder/)
  })

  it('can be removed when unused, dropping out of category defaults', async () => {
    await as(RILEY, `select remove_placeholder_member('${jordanPlaceholder}')`)
    expect(
      await admin(`select 1 from group_members where id = '${jordanPlaceholder}'`),
    ).toEqual([])
    const [{ split_weights }] = await admin<{
      split_weights: Record<string, number>
    }>(`select split_weights from expense_categories where name = 'Trips'`)
    expect(split_weights).toEqual({ [SAM]: 50, [alexPlaceholder]: 30 })
  })
})

describe('joining with an invite code', () => {
  it('previews the group and who the newcomer might be', async () => {
    await expect(as(ALEX, `select preview_invite('NOPE')`)).rejects.toThrow(
      /invalid invite code/,
    )
    const [{ p }] = await as<{ p: unknown }>(
      ALEX,
      `select preview_invite('HOUSE1') as p`,
    )
    expect(p).toEqual({
      group_name: 'House',
      already_member: false,
      placeholders: [{ id: alexPlaceholder, display_name: 'Alex' }],
    })
    const [{ p: forSam }] = await as<{ p: { already_member: boolean } }>(
      SAM,
      `select preview_invite('HOUSE1') as p`,
    )
    expect(forSam.already_member).toBe(true)
  })

  it('shows a newcomer nothing until they join', async () => {
    expect(await as(ALEX, `select * from expenses`)).toEqual([])
  })

  it('refuses a claim from a member or with the wrong code', async () => {
    await expect(
      as(SAM, `select claim_placeholder_member('HOUSE1', '${alexPlaceholder}')`),
    ).rejects.toThrow(/already a member/)
    await expect(
      as(ALEX, `select claim_placeholder_member('WRONG1', '${alexPlaceholder}')`),
    ).rejects.toThrow(/invalid invite code/)
  })

  it('hands a placeholder and everything on it to the new account', async () => {
    const [{ name }] = await as<{ name: string }>(
      ALEX,
      `select (claim_placeholder_member('HOUSE1', '${alexPlaceholder}')).name`,
    )
    expect(name).toBe('House')

    expect(
      await admin(
        `select user_id, display_name from group_members where id = '${alexPlaceholder}'`,
      ),
    ).toEqual([{ user_id: ALEX, display_name: 'Alex' }])
    expect(
      await admin(`select paid_by from expenses where id = '${cabinExpense}'`),
    ).toEqual([{ paid_by: ALEX }])
    expect(
      (
        await admin<{ user_id: string }>(
          `select user_id from expense_splits where expense_id = '${cabinExpense}' order by 1`,
        )
      ).map((r) => r.user_id),
    ).toEqual([SAM, RILEY, ALEX])
    expect(
      await admin(`select paid_by, paid_to from payments order by amount`),
    ).toEqual([
      { paid_by: ALEX, paid_to: RILEY },
      { paid_by: SAM, paid_to: ALEX },
    ])
    expect(
      await admin(
        `select split_weights from expense_categories where name = 'Trips'`,
      ),
    ).toEqual([{ split_weights: { [SAM]: 50, [ALEX]: 30 } }])
    expect(
      await admin(
        `select details -> 'expense' ->> 'paid_by' as paid_by
         from activity_log where action = 'expense_deleted'`,
      ),
    ).toEqual([{ paid_by: ALEX }])
  })

  it('leaves nothing pointing at the old placeholder id', async () => {
    const [{ n }] = await admin<{ n: number }>(`
      select (
        (select count(*) from expenses where paid_by = '${alexPlaceholder}') +
        (select count(*) from expense_splits where user_id = '${alexPlaceholder}') +
        (select count(*) from payments
          where paid_by = '${alexPlaceholder}' or paid_to = '${alexPlaceholder}')
      )::int as n`)
    expect(n).toBe(0)
  })

  it('lets them read the group afterwards', async () => {
    const [{ n }] = await as<{ n: number }>(
      ALEX,
      `select count(*)::int n from expenses`,
    )
    expect(n).toBe(2)
  })

  it('only allows a placeholder to be claimed once', async () => {
    await expect(
      as(EVE, `select claim_placeholder_member('HOUSE1', '${alexPlaceholder}')`),
    ).rejects.toThrow(/already been taken over/)
  })

  it('still lets someone join as a new member', async () => {
    const [{ name }] = await as<{ name: string }>(
      EVE,
      `select (join_group_by_invite('HOUSE1', 'Eve')).name as name`,
    )
    expect(name).toBe('House')
  })
})

describe('placeholders and the older functions', () => {
  let pair = ''
  let pat = ''

  it('can be one side of a two-person percentage split', async () => {
    ;[{ id: pair }] = await as<{ id: string }>(
      SAM,
      `insert into groups (name, invite_code, created_by)
       values ('Pair', 'PAIR22', '${SAM}') returning id`,
    )
    await as(
      SAM,
      `insert into group_members (group_id, user_id, display_name)
       values ('${pair}', '${SAM}', 'Sam')`,
    )
    ;[{ id: pat }] = await as<{ id: string }>(
      SAM,
      `select (add_placeholder_member('${pair}', 'Pat')).id`,
    )
    await as(
      SAM,
      `select set_group_split_mode('${pair}', 'percentage', '${SAM}', 60, '${pat}', 40)`,
    )
    expect(
      await admin(
        `select split_percentage::int as pct from group_members
         where group_id = '${pair}' order by pct`,
      ),
    ).toEqual([{ pct: 40 }, { pct: 60 }])
  })

  it("don't keep a group alive once the last account holder leaves", async () => {
    await as(SAM, `select leave_group('${pair}')`)
    expect(await admin(`select 1 from groups where id = '${pair}'`)).toEqual([])
  })
})
