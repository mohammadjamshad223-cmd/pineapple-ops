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
| Wages private | Only the owner can read pay rates. The MOD sees labor **%** only, never dollars. |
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
src/app/api/cron/daily nightly cleanup job
src/components/        camera, checklist row, labor alert, shared buttons
tests/db.test.ts       rule tests
```

## Coming next
- **Phase 2:** owner nightly dashboard (car count, revenue by package, average ticket, upsell rate vs. same day last week, checklist %, MISSED list, photo gallery) and all flags (rushed checklists, too-fast tickets, photos too close together, reused photos, labor alerts ignored).
- **Phase 3:** inventory (opening/closing counts, expected vs. actual usage, low stock), labor reports, the Grok API (read access + limited write: mark flags reviewed, add comments) with OpenAPI spec, and the 8:30 PM summary.
