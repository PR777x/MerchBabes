# Welcome to MerchBabes

A fan-to-fan concert merch board. Fans post **wants** for merch from shows they can't make; **heroes** who are going grab it and hand it off. Heroes can also post **drops** (extra merch they have). Live at **[merchbabes.com](https://merchbabes.com)**.

This page is the quick start for working on it. The [README](README.md) goes deeper on payments and setup history (parts of it describe the original Vercel/Stripe plan; where they differ, this page is current).

> **No secrets in this repo, ever.** The repo is public. Keys live in Google Cloud Secret Manager, Supabase, and GitHub Actions secrets. Never paste a key into code, an issue, a commit or a chat. If one leaks, rotate it.

---

## Where things stand

- **Beta "direct deal" mode.** Payments are off (`payments_enabled = 0` in the `app_settings` table). Fan and hero agree on price, payment and hand-off themselves in the deal thread. The Stripe/Shippo code is built but dormant.
- Main pieces already live: the board (wants and drops), shows and cons, band pages, deals with hand-off codes and photo checks, trust lines, reputation and reviews, show night mode, the merch-table price board with sold-out reports, saved searches, following bands and people, phone alerts, email and the morning roundup, the Pit Log link, and the admin page.

## The stack

| Piece | What it does | Where to look |
|---|---|---|
| **Next.js 15** (App Router, server actions) | The whole site | `src/` |
| **Supabase** | Postgres database, sign-in, photo storage | Supabase dashboard |
| **Firebase App Hosting** | Builds and serves the site (Cloud Run, us-east4) | Firebase console → App Hosting → `merchbabes` |
| **GitHub Actions** | CI on every push; daily show import | `.github/workflows/` |
| **Resend** | Email (notices, morning roundup, sign-in links via Supabase SMTP) | Resend dashboard |
| **Ticketmaster Discovery API** | Imports shows, tours and cons every morning | `scripts/import-shows.mjs` |
| **Wikipedia + Wikidata/Commons** | Band bios and photos (freely licensed, credited on the band page), fetched when a band page is opened | `src/lib/artists.ts` |
| **Web push (VAPID)** | Phone alerts | `src/lib/push.ts`, `public/sw.js` |
| **Pit Log** (thepitlog.com, separate repo) | Syncs show listings both ways for linked accounts | `src/lib/pitlog.ts`, `/api/pitlog/sync` |

## Access you need

Ask Pat to invite you to each:

1. **GitHub**: collaborator on `PR777x/MerchBabes` (push and run workflows).
2. **Supabase**: organization member (Developer or Administrator role).
3. **Firebase / Google Cloud**: project `merchbabes-cf19c` (to see rollouts and logs, and manage secrets).
4. **Resend** (optional): team member, to see email delivery.

To use the site's **Admin** page, Pat sets `is_admin = true` on your row in the `profiles` table (Supabase → Table Editor).

---

## How a change goes live

```
edit → push to main → GitHub Actions "Lockfile and build check" (tests, type-check, build)
     → Firebase App Hosting builds and rolls out (about 5 minutes)
```

- If CI fails, fix it before anything else; Firebase may still try to deploy.
- If a Firebase rollout fails, the **previous version stays live**. Check Firebase console → App Hosting → Rollouts for the error.
- A new `package.json` dependency: CI commits the updated `package-lock.json` for you. The first Firebase rollout can fail until that commit lands; it fixes itself on the next one.

## Database changes (the SQL routine)

Every database change is a numbered file in `supabase/migrations/` (0001 → 0021 so far; 0020 was run in the live database and isn't in this repo). They are **not applied automatically**:

1. Write the next file, e.g. `0022_something.sql`. Make it safe to run twice (`create … if not exists`, `drop policy if exists` before `create policy`, `create or replace function`). **End it with the log line**, so Admin → Changes knows it was run:
   ```sql
   insert into public.migration_log (name) values ('0022_something') on conflict (name) do nothing;
   ```
2. Add it to `supabase/tests/run.sh` (it runs every migration twice to prove that) and add checks for the new rules at the bottom.
3. Run the tests locally (below), push the code.
4. Paste the whole file into **Supabase → SQL Editor → New query → Run**.
5. Check **Admin → Changes**: the file should flip from “Not run yet” to “Run”. The Overview flags any SQL file that’s in the live code but hasn’t been run.

Write the app code so it **degrades quietly before the SQL is pasted** (catch the "table doesn't exist" error and show "turns on after the latest database update"), because code deploys before anyone pastes SQL.

### Rules of the road for SQL

- Every table has **row-level security** on. Grant only the columns people need (`grant insert (col, col) …`).
- Server-only tables: `revoke all … from anon, authenticated`; the server reads them with the service role.
- Supabase blocks `update`/`delete` without a `where` clause via the API (pg_safeupdate), so always filter.
- The `anon` role has a 3-second statement timeout; heavy jobs run with the service role.

## Running things locally

```bash
npm install
cp .env.example .env.local     # fill in from Supabase → Project settings → API (never commit it)
npm run dev                    # http://localhost:3000
npx tsc --noEmit               # type-check
node --test scripts/catalog.test.mjs   # import parser tests
```

Phone alerts need `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`; without them the toggle just says alerts aren't set up.

### Database rule tests

`supabase/tests/run.sh` runs 282 checks (who can read, write, accept, see what) against a **throwaway local Postgres 16**. It drops and recreates its own database, so **never point it at the real Supabase project**.

---

## Scheduled jobs

| Job | When | What |
|---|---|---|
| **Import shows** (`.github/workflows/import-shows.yml`) | Daily 5:23 AM Eastern, or run it by hand from the Actions tab | Pulls Ticketmaster shows (PA, NJ, NY, DE, MD, DC for 180 days, plus nationwide dates for followed bands and cons), then calls `/api/import/daily`, which: updates band counts, sends show reminders and "show's over" nudges, sends the morning email roundup, clears stand-in band photos, and deletes old activity and error logs |

**List duplicate shows** (`.github/workflows/list-duplicates.yml`) is read-only and runs only by hand: it prints upcoming shows that have more than one page.

The import needs the GitHub secrets `TICKETMASTER_API_KEY` and `MB_IMPORT_TOKEN`. If Admin → Health says the import is overdue, check this workflow first.

## Secrets and settings (names only)

Firebase reads these from `apphosting.yaml`; secret values live in **Google Cloud Secret Manager** (project `merchbabes-cf19c`).

| Name in the app | Secret Manager name | What it is |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `supabase-url` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `supabase-anon-key` | Public browser key |
| `SUPABASE_SERVICE_ROLE_KEY` | `supabase-service-role-key` | Full-access server key. Most sensitive. |
| `RESEND_API_KEY` | `resend-api-key` | Sending email |
| `PITLOG_SYNC_SECRET` | `pitlog-sync-secret` | Shared with Pit Log's `MERCHBABES_SYNC_SECRET` |
| `VAPID_PRIVATE_KEY` | `vapid-private-key` | Phone alerts (the public half is in `apphosting.yaml`) |

To add a new secret: create it in Secret Manager (or `firebase apphosting:secrets:set <name>`), **grant the App Hosting backend access**, and only then reference it in `apphosting.yaml`. Referencing a secret that doesn't exist yet makes the rollout fail.

Other places with keys: **Supabase → Authentication → Attack Protection** (hCaptcha secret), **Supabase → Authentication → SMTP** (Resend), **GitHub → Settings → Secrets → Actions** (Ticketmaster key, import token).

---

## Map of the code

```
src/app/                 pages (one folder per URL)
  page.tsx               the board (wants / drops)
  shows/ bands/ shop/    shows & cons, band list, band pages
  wants/ drops/ orders/  listings and deal pages
  tonight/               show night mode
  me/ u/ people/         My Pass, profiles, people search and follows
  admin/                 admin tabs: Overview, People, Deals, Listings, Traffic, Health, Changes, Tools
  actions/               server actions (every form posts to one of these)
  api/                   import routes, Pit Log sync, page counter, error log, calendar feed, push, exports
src/lib/                 shared logic
  notify.ts alerts.ts    notices: bell + phone + email, following each person's choices (prefs.ts)
  digest.ts emailHtml.ts morning roundup and the branded email template
  trust.ts scam.ts       trust line numbers, scam-message warnings
  pitlog.ts              Pit Log link
  adminData.ts           everything the admin tabs load
src/components/          shared UI pieces
supabase/migrations/     database changes, in order
supabase/tests/run.sh    database rule tests
scripts/                 Ticketmaster import (+ tests)
```

## House style

- Plain words on screen: "deal", "hand-off", "want", "drop", "hero", "fan". No jargon, no exclamation-mark hype.
- Every page has to work at phone width (375px) with nothing scrolling sideways.
- Errors are friendly sentences that say what to do next.
- Anything that sends a notice goes through `notify()` (deal stuff) or `alerts.ts` (fan-out), so it respects people's Phone / Email / Off choices.

## Where to look when something breaks

1. **Admin → Health**: service status, browser errors grouped with the page and the code line.
   **Admin → Changes**: every push (who, when, whether its checks passed, which one is live) and which SQL files have been run.
2. **Firebase console → App Hosting → Logs**: server errors (a "Page crashed … digest XYZ" in Health matches a line here).
3. **GitHub → Actions**: CI and the daily import.
4. **Supabase → Logs**: database and sign-in errors.
