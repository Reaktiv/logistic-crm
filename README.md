# Dispatch CRM (Amazon Relay) — Phase 1

Internal web app for a trucking dispatch team. It replaces two Google Sheets:

- **Update Board** — live driver status board (styled as a copy of the original sheet)
- **Loads** — weekly loads table, plus a per-dispatcher weekly summary

Everything is **realtime, Google-Sheets style**: a change on one screen — even a single typed
character — shows on every other open screen without a refresh.

Stack: Next.js (App Router) + TypeScript + Tailwind + shadcn/ui · Supabase (Postgres, Auth,
Realtime, RLS) · Zustand.

---

## 1. Local setup

Requirements: Node 20+, Docker (for the local Supabase stack).

```bash
npm install
npm run db:start                 # starts local Supabase (first run downloads images)
npx supabase status -o env       # prints ANON_KEY and SERVICE_ROLE_KEY
                                 # put them in .env as the LOCAL_ variables below
npm run db:reset                 # migrations + seed data + creates the shared login
npm run dev:local                # http://localhost:3000 on the local database
```

Sign in with `LOCAL_SHARED_LOGIN_EMAIL` / `LOCAL_SHARED_LOGIN_PASSWORD` from `.env`.

**`npm run dev` works with the live database**: what you change there changes on the live site too.
Supabase Studio (table editor, logs) runs at http://127.0.0.1:54323.

### Environment variables

There is one file, `.env` (git-ignored). The plain names are the live site; the same names with a `LOCAL_`
prefix are the local database and are used by `dev:local`, `create-user`, `db:reset` and `test:e2e`.

| Variable | Used by | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser + server | public key; it can do nothing without signing in |
| `SUPABASE_SERVICE_ROLE_KEY` | `npm run create-user`, `create-user:prod` | admin key. **Never** expose it to the browser. The web app itself does not need it |
| `SHARED_LOGIN_EMAIL`, `SHARED_LOGIN_PASSWORD` | `npm run create-user`, `create-user:prod`, e2e test | the one shared account |
| `BOT_TOKEN`, `BOT_USERNAME` | — | the Telegram bot |

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js on the live database |
| `npm run dev:local` | Next.js on the local database |
| `npm run db:start` / `db:stop` | local Supabase stack |
| `npm run db:reset` | re-apply all migrations, seed, re-create the shared login |
| `npm run db:types` | regenerate `src/lib/database.types.ts` from the schema |
| `npm run create-user:prod` / `create-user` | create the shared login, or change its password (live / local) |
| `npm run test:db` | database logic tests (pgTAP) |
| `npm run test:e2e` | Playwright realtime test (two browser contexts) |

## 2. The shared login

There are no user profiles or roles in this phase: the whole team signs in with **one** email +
password. Public sign-up is disabled, so the account can only be created with the service role:

```bash
# create it, or change the password later (same command)
npm run create-user:prod
```

(Set `SHARED_LOGIN_EMAIL` and `SHARED_LOGIN_PASSWORD` in `.env` first. You can also do this in the Supabase
dashboard: *Authentication → Users*.) Sessions are long-lived — office computers stay signed in
until someone presses **Logout**. To sign everyone out, change the password and use
*Authentication → Users → Sign out user* in the dashboard.

Later, per-user accounts can be added without touching existing data: `dispatchers.user_id`,
`loads.created_by`, `driver_status_log.changed_by` and `load_log.changed_by` already exist
(nullable, filled from `auth.uid()`).

## 3. Tests

```bash
npm run test:db     # 48 pgTAP assertions
npm run test:e2e    # needs the local stack running + seeded (npm run db:reset)
```

- **Database** (`supabase/tests/database`): week assignment (Sunday start, timezone edge around
  midnight, business-timezone change), commission snapshot, duplicate load ID (case / whitespace
  variants), cancelled loads excluded from totals, the driver-status trigger, and the scheduled job.
- **E2E** (`e2e/realtime.spec.ts`): two browser contexts — a character typed in a notes cell in A
  appears in B in under 1 second (typically 20–40 ms locally); a load added in A appears on B's
  Update Board and Loads page without reload. The test leaves one `E2E…` load behind; `npm run db:reset` cleans up.

## 4. Deploy (Vercel + Supabase)

1. **Supabase**: create a project, then
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push            # applies supabase/migrations (do NOT run seed.sql in production)
   ```
   The migrations enable `pg_cron` and schedule the status job themselves.
2. **Supabase dashboard**
   - *Authentication → Sign In / Providers*: turn **off** "Allow new users to sign up".
   - *Realtime → Settings*: turn **off** "Allow public access" so only private (authorized) channels work.
3. **Shared login**: fill in `.env` (production keys; git-ignored) and run `npm run create-user:prod` (see §2).
4. **Vercel**: import the repo, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   (the service role key is not needed by the web app), deploy.
5. Add companies, dispatchers and drivers under **Settings**, and check **Settings → General**
   (business timezone, default commission).

## 5. How it works

### Business rules live in Postgres

The web app (and the future bot) only call tables / views / RPCs; React contains no business logic.

| Rule | Where |
| --- | --- |
| Business timezone + default commission | `settings` (single row) — *Settings → General* |
| Week = Sunday 00:00 → Saturday 23:59 in the business timezone; a load belongs to the week of its pickup | `week_start_for()` — the one definition; `loads.week_start` is filled by trigger and recomputed if the timezone changes |
| Commission % snapshot on each load | `loads_before_write` trigger → `loads.commission_pct`; `commission` and `rpm` are generated columns |
| Duplicate load ID | `loads.load_id_norm` (uppercase, whitespace removed) is unique → error `This load already exists` (SQLSTATE `23505`) |
| Company auto-filled from driver | `loads_before_write` trigger |
| "Load saved" → driver becomes Covered, PU location, ready time | `loads_after_insert_driver` trigger |
| A driver's unfinished loads cannot overlap in time | `loads_no_overlap` trigger; the form and the Loads page mark it red |
| Prebook = the driver has at least two unfinished loads | `loads_refresh_prebook` trigger |
| Status automation over time | `run_status_job()` every minute via `pg_cron` |
| Totals (cancelled loads excluded) | views `v_driver_board`, `v_dispatcher_week` |
| Audit trail | `driver_status_log`, `load_log` (triggers) |
| Board statuses (names, colours, order, "counts as ready") | table `driver_statuses`, edited in Settings → Statuses; `drivers.status` stores its `key`. The keys `covered`, `on_the_way`, `ready_today`, `not_ready` are used by the automation and cannot be deleted |
| Access | RLS: `authenticated` = full access, `anon` = nothing; Realtime topic `crm` is private |

### Telegram pickup reminders (`bulutcabot/`)

A bot on Telegram's serverless platform reminds everyone who pressed `/start` before each booked load's
pickup: 90, 60, 30 and 15 minutes by default, editable for everybody with the bot's inline buttons.

- The bot's schedule (`tasks/remind`) runs every minute in the cloud and reads the booked loads of the next
  48 hours from the **production** Supabase project; a local database is not visible to it.
- It reads them through `bot_upcoming_loads(token)`, which opens nothing else. `npm run connect` (in
  `bulutcabot/`) makes a new token and replaces the old one; run it once per Supabase project.
- In `bulutcabot/`: `npm test` checks the reminder rules, `npm run deploy` deploys the bot.

### Status automation (kept deliberately simple)

When a load is **added** (booked / in transit, drop-off still ahead): driver → `covered`,
`pu_location` = pickup, `current_location` = drop-off location, `ready_at` / `ready_tz` =
drop-off time ("Current Location" is where the driver will be empty, so the next load is searched from there). Back-filled loads that
are already delivered / cancelled / TONU do not touch the board. 

**Prebook** is "Yes" when the driver has at least two unfinished loads (booked / in transit): hauling one with
the next one booked, or a far pickup with a short load before it. It is recounted when a load is added, deleted,
finished, cancelled or moved to another driver; a manual choice on the board stays until then.

Every minute `run_status_job()`:

1. **Pickup passed** — load `booked → in_transit`; driver `covered → on_the_way`.
2. **Drop-off passed** — load `in_transit → delivered`; then
   - no next load: driver → `ready_today`, PU location cleared, `current_location` = drop-off location;
   - next load booked: driver → `covered`, PU location / current location / ready time point at the next load.
3. **Drop-off is today** (business timezone) with nothing else booked — driver `on_the_way → ready_today`
   (this is what "Ready (today) trucks" counts).

Manual overrides always win: steps 1–2 fire once per load and only move a driver out of a status the
automation itself set (a driver marked Home / Not Ready stays that way). Cancelling a load does not
roll the driver back — fix the board by hand. Run the job manually with `select public.run_status_job();`.

### Realtime

One **private** Supabase Realtime channel, topic `crm`:

| Layer | Mechanism | Events |
| --- | --- | --- |
| Live typing (ephemeral) | Broadcast, client → clients, ≤ 1 message / 50 ms per cell | `cell_typing` `{table,row_id,field,value,user}`, `cell_done`, `cell_focus` |
| Committed data | **Broadcast from Database** (`realtime.broadcast_changes` triggers on `drivers`, `loads`, `companies`, `dispatchers`, `settings`) | `INSERT` / `UPDATE` / `DELETE` with `{table, record, old_record}` |
| Who is online / focused where | Presence (one entry per browser tab: random id + color) | `sync` |

- Text cells save 400 ms after typing stops and on blur; selects save immediately. Writes are
  optimistic and roll back with a toast on failure.
- Conflicts: every save updates only the edited field (field-level last-write-wins); stale events are
  dropped by `updated_at`. A cell you are typing in is never overwritten by incoming updates, and a
  cell someone else is in shows their colored outline.
- Rows live in a Zustand store keyed by id; an event patches one row and each cell subscribes to its
  own field, so nothing else re-renders. The table is never refetched on an event.
- On reconnect / tab wake-up the visible data is resynced once, then live events continue. The
  sidebar shows **Live / Reconnecting…** and the number of screens online.
- Supabase limits Presence to 5 calls per client per 30 s, so focus changes are sent instantly as a
  `cell_focus` broadcast and Presence follows a few seconds later (it is the source of truth for
  screens that join later and for screens that leave).

### Project layout

```
supabase/migrations/   schema, triggers, views, RPCs, RLS, realtime, pg_cron job
supabase/seed.sql      demo data (local only)
supabase/tests/        pgTAP tests
src/proxy.ts           auth gate (redirects signed-out visitors to /login)
src/lib/data.ts        snapshot, in-place patches, optimistic writes
src/lib/realtime.ts    channel, typing broadcast, presence, reconnect
src/lib/store.ts       Zustand store (rows keyed by id)
src/components/board/  Update Board
src/components/loads/  Loads page          src/components/load-sheet.tsx  Add / edit load form
src/components/dispatchers/, settings/
e2e/                   Playwright test
```

## 6. Connecting the Telegram bot

The bot (Python, aiogram) runs separately and talks to the **same Supabase database**. It needs no
business logic of its own — it calls the same RPCs and views as the web app, and every write it makes
is pushed to all open screens automatically (the broadcast is a database trigger).

**Connection.** Use the project URL + **service role key** on the bot server (`supabase-py`), or a
direct Postgres connection. The service role bypasses RLS, so keep the key on the server only.

**Who is talking.** Put each dispatcher's Telegram user id in *Settings → Dispatchers → Telegram ID*
(`dispatchers.telegram_id`, unique). On every message:

```python
d = sb.table("dispatchers").select("id,name,is_active").eq("telegram_id", message.from_user.id).maybe_single().execute()
if not d or not d.data or not d.data["is_active"]:
    return await message.answer("You are not registered as a dispatcher.")
dispatcher_id = d.data["id"]
```

**What to call.**

| Bot feature | Use |
| --- | --- |
| Book a load | RPC `add_load(p_load_id, p_driver_id, p_pickup_local, p_pickup_tz, p_pickup_location, p_dropoff_local, p_dropoff_tz, p_dropoff_location, p_miles, p_rate, p_dispatcher_id)` |
| "Is this ID already booked?" | RPC `load_id_exists(p_load_id)` |
| Edit / cancel a load | RPC `update_load(p_id, …, p_status)` |
| Driver list, statuses, Current vs Required | view `v_driver_board` |
| Change a driver's status / locations / notes | `update drivers set … where id = …` (status fields only) |
| Set ready time | RPC `set_driver_ready(p_driver_id, p_ready_local, p_ready_tz)` (`null` time = unknown) |
| Weekly loads | view `v_weekly_loads` (filter `week_start`, `dispatcher_id`, `driver_id`) |
| "My week": loads, miles, gross, commission | view `v_dispatcher_week` (filter `dispatcher_id`, `week_start`) |
| Current week's Sunday | RPC `current_week_start()` |

```python
try:
    load = sb.rpc("add_load", {
        "p_load_id": "115TB8G9H",
        "p_driver_id": driver_id,
        "p_pickup_local": "2026-12-01 08:00",   # wall-clock time as shown on Relay
        "p_pickup_tz": "America/Chicago",       # EST/CST/MST/PST -> America/New_York | Chicago | Denver | Los_Angeles
        "p_pickup_location": "Baton Rouge, LA",
        "p_dropoff_local": "2026-12-02 10:00",
        "p_dropoff_tz": "America/New_York",
        "p_dropoff_location": "Sparrows Point, MD",
        "p_miles": 1194,
        "p_rate": 9000.00,
        "p_dispatcher_id": dispatcher_id,       # required: drivers have no assigned dispatcher
    }).execute()
except APIError as e:
    # e.code == "23505" -> "This load already exists"; "22023" -> validation message (show e.message)
    await message.answer(e.message)
```

`add_load` validates everything, snapshots the dispatcher's commission %, assigns the week, updates
the driver's status, writes the audit log and broadcasts to every screen — identical to the web form.
Through the service role `created_by` / `changed_by` are `NULL` (there is no signed-in user).

## 7. Out of scope (later phases)

Individual user accounts / roles, the Telegram bot itself, Relay CSV import / reconciliation, admin
approval / closing of weeks, Excel export, KPI tiers.
