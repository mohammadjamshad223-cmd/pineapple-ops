# Pineapple Ops

Remote accountability app for **Pineapple Autospa**: a phone app (PWA) the MOD runs all day and the owner audits every night.

- **Stack:** Next.js 15 (App Router) + Supabase (Postgres, Auth, Storage) + Vercel
- **Time zone:** America/Chicago, everywhere
- **Phase 1 (this release):** logins (Owner + MOD), employees & wages, time clock, car tickets with required before/after photos, menu & membership pricing, upsell + Google-review tracking, the checklist engine with server timestamps, labor-% alerts, the audit log, and 7-day photo cleanup.

---

## How the "no cheating" rules are enforced

These rules live **in the database**, so they hold even if someone skips the app and calls the API with the MOD's login:

| Rule | How |
|---|---|
| Server time only | Every timestamp is set by Postgres `now()`. The phone's clock is stored next to photos for comparison only. |
| No direct edits | Logged-in users can only **read** tables. Every change goes through a database function that checks the role and the ticket step. |
| Steps can't be skipped | A car can't move on without all BEFORE photos → a package → an upsell pitch (or a reason) → every quality item → all AFTER photos → walkaround + review request → Cash/Card. |
| Live camera only | Photos come from the in-app camera (no gallery button). Each photo gets a fingerprint (`dhash`) so a reused photo can be caught (flagged in Phase 2). |
| Nothing hard-deleted | `DELETE` is blocked on every business table. Tickets are voided with a reason. People and menu items are deactivated. |
| Audit log | Every insert and change records who, when, old value, new value and reason. The log itself can't be edited or deleted, even by the owner. |
| Pay rates | The owner and the MOD can add employees and set pay (owner decision, Dec 2026); every change is in the audit log. Only the owner can fix clock times or open the labor/payroll report. |
| Checklist status can't be faked | done / late / MISSED is calculated from server times and due times; it is never stored. |

`tests/db.test.ts` proves each of these against a real database (19 tests).

---

## Data model (short version)

Every business table has `location_id`. Shepherd is active, and Tidwell exists but is inactive. Roles are rows in `user_roles` (user, location or all, role), so new locations and roles don't need a rewrite.

- `locations`: hours for DST and standard time, Google review link, labor target %
- `profiles`, `user_roles`: logins and roles (`owner`, `mod`)
- `employees`, `employee_pay_rates` (history, owner-only), `time_entries`
- `location_days`: one row per day: hours that day, closed (rain) + reason
- `catalog_items` (package / add-on / membership) + `catalog_prices` (per vehicle class), `discounts`, `members`
- `photo_slots`: required angles (2 exterior, 2 interior, 1 trunk)
- `car_tickets`, `ticket_line_items`, `ticket_upsell_pitches`, `ticket_crew` (who was clocked in at open/close), `ticket_photos`
- `checklist_templates` → `checklist_template_items` → daily/per-car `checklist_runs` → `checklist_run_items` (snapshot + server timestamps). View: `checklist_items_v` adds status.
- `labor_alerts`: each time the MOD was alerted and when he tapped "Got it"
- `audit_log`: append-only

SQL is in `supabase/migrations/` in order.

---

## Run it on your computer

Needs Node 20+ and Docker Desktop.

```bash
npm install
```

```bash
cp .env.example .env.local
```

```bash
npm run db:start
```

`db:start` prints an API URL, an anon key and a service_role key. Put them in `.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) and pick the owner and MOD emails and passwords. Then:

```bash
npm run db:reset
```

```bash
npm run dev
```

Open http://localhost:3000 and sign in with OWNER_EMAIL or MOD_EMAIL.

`db:reset` builds the database and runs `npm run seed`, which creates:
- **Shepherd**: the real location, empty, with the full menu, checklists and photo angles.
- **Shepherd (Sample Data)**: a practice copy with 2 weeks of made-up history (≈440 cars, 6 employees, 24 members, one rain day, some missed and rushed checklists). Switch to it from the dropdown at the top.
- **Tidwell**: added but inactive.

## Test it

```bash
npm test
```

Runs the database rule tests against your local Supabase (they refuse to run against a non-local database). Also:

```bash
npm run typecheck
```

```bash
npm run lint
```

---

## Deploy (Supabase + Vercel)

### 1. Supabase
1. Create a project at supabase.com. Use the **Pro plan** ($25/mo): free projects pause when idle and only hold 1 GB of photos.
2. **Authentication → Sign In / Providers → Email:** turn **off** "Allow new users to sign up". Only the seed script creates logins.
3. From this folder, link and push the database:
   ```bash
   npx supabase login
   ```
   ```bash
   npx supabase link --project-ref YOUR-PROJECT-REF
   ```
   ```bash
   npx supabase db push
   ```
4. Put the project's URL, anon key and service_role key (Project Settings → API) in `.env.local`, set strong owner/MOD passwords, then:
   ```bash
   npm run seed
   ```
   Add `-- --no-sample` to skip the practice location: `npm run seed -- --no-sample`.

### 2. Vercel
1. vercel.com → **Add New → Project** → import `pineapple-ops` from GitHub.
2. Add Environment Variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` (any long random string).
3. Deploy. `vercel.json` schedules the nightly job (`/api/cron/daily`, about 2:30 AM Houston). It deletes photo files older than 7 days and prepares the next day's checklists. Vercel's terms require the Pro plan for business use.

### 3. Put it on the MOD's phone
- **iPhone (Safari):** open the site → Share → **Add to Home Screen**.
- **Android (Chrome):** open the site → ⋮ → **Install app**.
- The first time a photo is taken, tap **Allow** for the camera.

### 4. First things to set (Owner tab)
1. **Location settings:** Google review link (for the QR code), hours, labor alert % (default 37%).
2. **Employees & wages:** add your crew with hourly rates.
3. **Menu & prices:** check the menu. Members get 30% off add-ons by default; tint and ceramic are set to 0% member discount. Change either if you want.

---

## Project layout

```
supabase/migrations/   database: tables, security, functions (the rules live here)
scripts/seed.mjs       creates logins, Shepherd, menu, checklists, sample data
src/app/(app)/         screens: home, cars, clock, lists, members, owner/*
src/app/actions/       server actions (call the database functions as the signed-in user)
src/app/api/photos     receives camera photos, compresses, fingerprints, stores
src/app/api/cron/daily nightly cleanup job + flag check
src/app/api/v1/         API for Grok (keys checked in src/lib/api.ts, spec in src/lib/openapi.ts)
src/components/        camera, checklist row, labor alert, shared buttons
tests/db.test.ts       rule tests
```

## Owner features (Phase 2 and 3)
- **Nightly report** (Owner → Open tonight's report): cars, revenue, average ticket and upsells vs. the same day last week, payments, Google reviews, loyalty cards, checklists, labor, inventory, flags and before/after photos.
- **Flags**: possible shortcuts or cheating, found by the database from server times: too-fast cars, checklists tapped through, photo bursts, reused photos, ignored labor alerts, voids after work, unclosed cars, skipped inventory counts, product missing overnight, unusually high use. Sensitivity is in Location settings.
- **Inventory**: the MOD counts every item at opening and closing (Home → Inventory). Used = morning − night. A count that goes up is a restock. The owner edits items in Owner → Inventory and can fix a past day.
- **Labor**: Owner → Labor shows hours, pay and labor % for any range up to 93 days, with a payroll CSV.

## API (for Grok and other tools)

Create a key in **Owner → API keys**. It is shown once; only a SHA-256 hash is stored. Keys belong to one location, can be turned off any time, are limited to 120 requests a minute, and every request is logged (shown on the same page).

- **Wages** (pay rates, pay per person, labor cost in dollars) are only included if the key has "Can see wages" on. Hours and labor % are always included.
- **Writes** are limited to marking a flag reviewed and commenting on a flag, need a key with writing on, and need the key in a header. Changes are logged under the key's name ("API: Grok").
- Send the key as `Authorization: Bearer pk_live_...`. GET requests also accept `?key=pk_live_...` for tools that can only open a link; the key then appears in server logs, so turn it off and make a new one if it leaks.

| Method | Path | What |
|---|---|---|
| GET | `/api/v1/me` | Check a key |
| GET | `/api/v1/summary?date=&format=text` | Plain-English day summary (the 8:30 PM report) |
| GET | `/api/v1/reports/nightly?date=` (also `/api/reports/nightly`) | Full nightly report JSON |
| GET | `/api/v1/flags?status=open\|reviewed\|all&from=&to=` | Flags with comments |
| POST | `/api/v1/flags/{id}/review` `{"note": "..."}` | Mark reviewed (write keys) |
| POST | `/api/v1/flags/{id}/comments` `{"body": "..."}` | Comment (write keys) |
| GET | `/api/v1/labor?from=&to=` | Labor hours/% (pay with wages on) |
| GET | `/api/v1/inventory?date=` | Counts, usage, restocks, low items |
| GET | `/api/v1/openapi.json` | OpenAPI 3.1 description (no key needed) |

Dates are `YYYY-MM-DD` business dates in Houston time; the default is today.

```bash
curl -H "Authorization: Bearer $KEY" "https://pineapple-ops.vercel.app/api/v1/summary?format=text"
```

**Grok 8:30 PM summary:** after creating a key, the API keys page shows a ready-made prompt. In Grok, create a daily task at 8:30 PM and paste it.

## Updating an existing database
Each phase that changes the database comes with a paste-once file in `supabase/` (`phase2-update.sql`, `phase3-update.sql`, `mod-employees-update.sql`). Run it in Supabase → SQL Editor **before** deploying that phase's code. New projects use `setup-all-in-one.sql`, which already includes everything.
