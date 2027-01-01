# Nickl

> Split expenses with friends.

A free, installable Splitwise alternative built as a Progressive Web App. Create a group, share an invite code, log who paid for what, and let the greedy-pairing algorithm settle everyone up in at most `k-1` transfers for `k` people.

- 💸 Expense logging with splits by percentage, exact amount or shares
- 🗓️ Month-by-month calendar view of everything the group has spent
- 🔎 Date-range filtering — this month, last 30 days, year to date, custom…
- 🧾 Search, and CSV export of whatever is listed
- 🏷️ Categories with per-category default splits and monthly breakdowns
- 🕘 Activity log of every change, with undo for deletions
- 🤝 Groups joined by 6-character invite codes
- 👤 Add people by name before they sign up; they take over their history when they join
- 🧮 Optimal-ish debt settlement (greedy pairing, integer-cent precision)
- 📱 Installable PWA — works offline once loaded
- 🌱 No fees, no ads, no premium tier

Backed by [Supabase](https://supabase.com) (Postgres + Auth) on the free tier; hostable for $0 on Vercel/Netlify/Cloudflare Pages.

---

## Tech stack

- **React 18** + **TypeScript** + **Vite**
- **Tailwind CSS v4**
- **vite-plugin-pwa** (Workbox service worker + manifest)
- **Supabase** (`@supabase/supabase-js`) for auth + Postgres
- **Vitest** for unit tests
- The original Streamlit prototype lives in `legacy/`

## Project layout

```
src/
  components/    Spinner, Sheet (bottom sheet / desktop dialog), BottomNav +
                 Sidebar (phone and desktop navigation), MonthBar, Icon set,
                 CategoryDot, Avatar, SplitSlider, SectionHead, EmptyState,
                 AuthShell, DateRangeBar (period picker)
  contexts/      AuthContext, ToastContext
  lib/           supabase client, generated types, settlement algorithm,
                 split/date/date-range/money helpers, category palette +
                 defaults
  pages/         AuthPage, GroupListPage, GroupDetailPage, GroupSettingsPage
  pages/group/   The four tabs behind the bottom nav (Expenses, Calendar,
                 Categories, Settle) plus the expense/category/payment sheets
supabase/
  schema.sql     Tables, indexes, RLS policies, RPCs — apply once per project
scripts/
  generate-icons.mjs  Rebuilds the PNG app icons in public/ from the logo
legacy/          The original Python/Streamlit version
```

## Categories, calendar, and split defaults

Every group gets a starter set of categories (Groceries, Utilities, Rent,
Supplies) the first time someone opens it; more can be added from the
**Categories** tab, each with its own colour and icon.

A category can carry its own **default split**. Precedence when a new expense
is created, most specific first:

1. a per-expense adjustment made in the expense sheet,
2. the category's `split_weights`, when its `split_mode` is `custom`,
3. the group's own default — percentage for a 2-person group in percentage
   mode, otherwise an even split.

If an expense only involves some of the people a category's weights cover, the
weights are renormalized to 100% across whoever is actually on it.

Expenses carry a `spent_at` date (not just `created_at`), which is what the
**Calendar** tab groups by: a month scrubber, a spend heat-map, per-day
drill-down, and a 6-month trend. Existing expenses are backfilled from
`created_at` when the schema migration runs. Deleting a category leaves its
expenses in place — they show up as uncategorized.

### Splitting one expense differently

The expense sheet offers four ways to divide an expense: **Equally** (or
**Default**, when the category or group has its own default split),
**Percent**, **Amounts** (type each person's dollar figure; they must add up to
the total) and **Shares** (relative parts such as 2 : 1 : 1). Switching method
carries the current result over as the starting point.

Only the resulting amounts are stored, not the method. When an expense is
reopened, `inferSplit` in [`src/lib/split.ts`](./src/lib/split.ts) picks the
simplest form that reproduces those amounts to the cent — tidy percentages,
then a small whole-number ratio, then the literal amounts.

## Date ranges

The **Expenses** and **Categories** tabs report on a date range rather than a
fixed month. Presets: this month, last month, last 30 days, last 3 months, year
to date, last year, all time — plus a custom from/to range, either side of
which can be left open. The arrows step to the neighbouring like-for-like
period: the previous month for a month, the same stretch of last year for year
to date, and the preceding N days for anything else. That same "previous
period" is what the category breakdown's +/- percentages compare against.

The **Calendar** tab stays month-by-month, and follows the range whenever the
range is a single calendar month. **Settle** always covers the group's whole
history — balances for part of a period wouldn't mean anything. The logic is
in [`src/lib/dateRange.ts`](./src/lib/dateRange.ts).

## Members without accounts

Not everyone has to sign up before a group is useful. In **Group settings →
Members**, add someone by name and they can be put on expenses and payments
straight away, with a balance like anyone else.

When that person later joins with the invite code, the join screen lists the
names the group has been using and asks whether they're one of them. Picking a
name takes it over: its expenses, payments, category defaults and balance move
to the new account. Or they can join as someone new.

A name can be removed again from the same list as long as nothing refers to it.

In the database a placeholder is a `group_members` row with a null `user_id`,
referred to elsewhere by that row's `id`. This is why the "person" columns
(`paid_by`, `paid_to`, `expense_splits.user_id`) are not foreign keys to
`auth.users`. Clients can't write such rows directly; adding, removing and
taking over all go through functions in
[`supabase/schema.sql`](./supabase/schema.sql).

## Search and export

The **Expenses** tab has a search box that matches an expense's description,
category, who paid, and amount. Words can be in any order (`riley pizza`), and
a number such as `42` or `$42.10` is matched against the amount. Search works
inside the selected date range and category; when that comes up empty but
there are matches elsewhere, one button widens it to all time.

**Export** downloads whatever is currently listed — after the date range,
category and search — as a CSV file, one row per expense with a column for
each person's share. Text that a spreadsheet would treat as a formula is
escaped. See [`src/lib/csv.ts`](./src/lib/csv.ts) and
[`src/lib/expenseSearch.ts`](./src/lib/expenseSearch.ts).

## Activity log and undo

The **Activity** tab lists who added, edited, deleted or restored each expense
and payment, newest first, with the before and after of every edited field.

Deleting an expense or a payment shows an **Undo** button for a few seconds.
After that, the person who created it can still bring it back with **Restore**
on its entry in the log; it returns with its original id, date and shares.

Entries are written by the app right after a change is saved, into the
`activity_log` table. That table has no update or delete policy, so the history
can't be edited afterwards. Names and amounts are copied into each entry as
text, so it still reads correctly after someone leaves the group or a category
is renamed. If the table is missing (the schema hasn't been re-applied since
this feature was added), everything else keeps working and the Activity tab
says why it's empty. See [`src/lib/activity.ts`](./src/lib/activity.ts).

## Setup

### 1. Supabase project

1. Create a free project at [supabase.com](https://supabase.com).
2. In the project dashboard, open **SQL Editor → New query** and paste the contents of [`supabase/schema.sql`](./supabase/schema.sql). Run it. (Idempotent — safe to re-run after schema edits.)
3. In **Authentication → Providers**, enable **Email**. If you want frictionless local testing, also toggle off "Confirm email" while developing.
4. In **Authentication → URL Configuration**, set:
   - **Site URL**: `https://nickl.vercel.app` (or whatever your prod URL is)
   - **Additional Redirect URLs**: add `http://localhost:5173` for local dev, plus any preview-deploy URLs (e.g. `https://*.vercel.app`)

   Without these, Supabase will reject sign-up confirmation links and password-reset redirects.
5. In **Project Settings → API**, copy the **Project URL** and the **anon public** key.

### 2. Environment variables

```sh
cp .env.example .env
```

Fill in the two values:

```
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGci...
```

The `anon` key is safe to ship in the client bundle — all access is gated by Row Level Security defined in `schema.sql`.

### 3. Install + run

```sh
npm install
npm run dev          # local dev server with HMR
npm run build        # production build to dist/
npm run preview      # preview the production build
npm test             # vitest run (unit tests for the settlement algorithm)
```

Open [http://localhost:5173](http://localhost:5173), sign up, and create a group.

## Deploying

The app is a static SPA. Any static host works.

### Vercel

```sh
npx vercel
```

When prompted, set the two `VITE_SUPABASE_*` env vars in the project settings. Vercel auto-detects Vite (`npm run build`, `dist/`).

### Netlify

```sh
npx netlify deploy --build
```

Same env vars. Build command `npm run build`, publish directory `dist`.

### Anywhere else

```sh
npm run build
# upload dist/ to S3 / Cloudflare Pages / GitHub Pages / your favorite host
```

Two things to set wherever you deploy:

- **Environment variables**: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` must be set at build time (Vite inlines them into the bundle).
- **SPA fallback**: serve `dist/index.html` for any unknown path. Vercel and Netlify do this automatically; if you're hosting elsewhere you may need to configure it.

## Testing the database schema

`npm test` also runs [`supabase/schema.test.ts`](./supabase/schema.test.ts),
which loads `schema.sql` into [PGlite](https://pglite.dev) (Postgres compiled
to WebAssembly, in memory) and checks it as different signed-in users: that it
applies on top of the previous schema without losing data, that it's safe to
re-run, and that the row-level security policies and functions behave. Supabase
itself is stood in for by a minimal `auth` schema, so this covers the SQL, not
Supabase's behaviour around it.

## How the settlement math works

For each group member we compute their **net balance** (sum of what they paid − sum of their share across all expenses). Positive = owed money, negative = owes money. Those balances are fed to a greedy pairing algorithm in [`src/lib/settlement.ts`](./src/lib/settlement.ts) that walks creditors and debtors and produces transfers — provably never more than `k − 1` transfers for `k` participants. All arithmetic runs in integer cents to avoid floating-point drift. Tests live in [`src/lib/settlement.test.ts`](./src/lib/settlement.test.ts).

## License

MIT © Jesse Thibodeau
