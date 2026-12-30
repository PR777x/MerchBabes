# MerchBabes · Phase 5a

> **New here?** Start with [ONBOARDING.md](ONBOARDING.md): how the site is built, how changes go live, and the SQL routine.

The real backend for MerchBabes: accounts, the board, held payments, shipping labels and payouts. Built with Next.js 15, Supabase (Postgres, Auth, Storage), Stripe Connect and Shippo. It deploys to Vercel.

> **Status.** Live at merchbabes.com on Firebase App Hosting. The database rules pass 282 automated checks against Postgres 16, and every push to `main` is type-checked and built by GitHub Actions before Firebase rolls it out.
>
> **Tour dates.** `.github/workflows/import-shows.yml` runs `scripts/import-shows.mjs` every morning: every concert in PA, NJ, NY, DE, MD and DC for the next 6 months, nationwide dates for bands people follow or list merch for, and fan conventions. It needs repository secrets `TICKETMASTER_API_KEY` and `MB_IMPORT_TOKEN` (printed by the 0007 migration). Band bios come from Wikipedia and photos from Ticketmaster or Wikimedia Commons, filled in when a band page is first opened.
>
> **Beta mode.** Until Stripe is set up, `app_settings.payments_enabled = 0`: accepted offers and claims become *direct deals* (no fees, no held money). The two people agree on payment and handoff in the private deal thread, the hero marks it handed off, and the fan confirms. Completed direct deals count toward reputation. Turn held payments on later with `update app_settings set value = 1 where key = 'payments_enabled';` once the Stripe keys are in place.

---

## How the money works

```
Fan accepts a hero's offer        ─┐
  or hero accepts a fan's claim   ─┴─▶ order: awaiting_payment (48 h to pay)
Fan enters address, pays (Stripe Checkout) ─▶ paid      money sits in MerchBabes' Stripe balance
Hero buys label in-app (Shippo)            ─▶ label_created
Carrier scans / delivers (tracking sync)   ─▶ shipped ─▶ delivered
Fan taps "It's in my hands"                ─▶ released  item price transferred to the hero
```

- **Separate charges and transfers.** The fan pays the platform. The hero's share moves to their Stripe Express account only on release. MerchBabes keeps the trust fee and whatever shipping money the label didn't use.
- **Automatic rules** (daily cron, all configurable in `app_settings`):
  - Unpaid after 48 hours: cancelled, and the listing goes back on the board.
  - Paid but not shipped within 7 days: the fan is refunded in full, and an unused label is voided.
  - Delivered with no confirmation or problem report after 3 days: the hero is paid automatically.
  - Payouts or refunds that failed partway: retried.
- **Problems.** The fan can report a problem any time before release, which freezes the money. You resolve it on `/admin` with **Refund fan** or **Pay the hero**. Card chargebacks freeze the order automatically.
- **No double charges or double payouts.** Every money move first claims the order's state in the database, then calls Stripe with an idempotency key and checks for an existing transfer or refund. A payment that lands after an order was cancelled, or a second checkout for an already-paid order, is refunded automatically.

### Address privacy, plainly
The fan's address is stored in a table no user can read, not even the fan. Heroes see a masked version (`742*** ****, Philadelphia, PA 191**`). **The full address is printed on the shipping label the hero downloads.** That can't be avoided when a person ships a package. The checkout page tells fans this and suggests a PO box or work address if they want privacy.

### Fee math: check this before launch
Defaults from your original spec: **$8.50 flat shipping** and a **$2.50 trust fee**. On a $50 item the fan pays $61. Stripe takes about $2.07 (2.9% + 30¢), and a tee label typically costs $4–6. That leaves roughly $1–2 per order. A hoodie label can run $9+, which puts that order at a loss. Stripe Connect also charges per active Express account and per payout; check current pricing on Stripe's site.

To charge a percentage instead (the larger of the flat and percentage fee applies):
```sql
update app_settings set value = 800 where key = 'fee_bps';  -- 8%
```

---

## Setup

You need accounts on **Supabase**, **Stripe**, **Shippo**, **Vercel** and **GitHub**. Stay in test mode everywhere until the full flow works.

### 1. Supabase
1. Create a project. In **SQL Editor**, run these in order: `supabase/migrations/0001_core.sql`, `0002_orders.sql`, `0003_storage.sql`, `0004_safety.sql`, `0005_beta_and_notifications.sql`, `0006_shows_profiles_follows.sql`, `0007_catalog_bands_reviews.sql`, `0008_fix_daily_jobs.sql`, `0009_faster_daily_jobs.sql`, `0010_pitlog_link.sql`, `0011_past_shows.sql`, `0012_showday_push_digest_traffic.sql`, `0013_trust_handoff_search.sql`, `0014_follow_people.sql`, `0015_admin_tools.sql`, `0016_notification_prefs.sql`, `0017_migration_log.sql`, `0018_launch_privacy.sql`, `0019_suspended_read_only.sql`, `0021_merge_duplicate_shows.sql`. (0020 was run in the live database and isn't in this repo.)
2. **Authentication → Providers**: Email is on by default. Google and Apple are optional and need their own OAuth credentials. The sign-in buttons show a friendly error until they're configured.
3. **Authentication → URL Configuration**: set the Site URL to your domain and add `https://YOUR-DOMAIN/auth/callback` (plus `http://localhost:3000/auth/callback` for local dev) to the redirect URLs.
4. Sign in once on the deployed site, then make yourself admin:
   ```sql
   update profiles set is_admin = true where id = (select id from auth.users where email = 'YOU@EXAMPLE.COM');
   ```

### 2. Stripe
1. **Connect → Get started**: choose **Platform**, with **Express** accounts for heroes. Fill in your platform profile and branding.
2. **Developers → API keys**: copy the secret key.
3. **Developers → Webhooks**: create **two** endpoints, both pointing at `https://YOUR-DOMAIN/api/stripe/webhook`:
   - **Your account** events: `checkout.session.completed`, `charge.refunded`, `charge.dispute.created`. Its secret goes in `STRIPE_WEBHOOK_SECRET`.
   - **Connected accounts** events: `account.updated`. Its secret goes in `STRIPE_CONNECT_WEBHOOK_SECRET`.

### 3. Shippo
1. **Settings → API**: copy the **test** token. Test labels are free and fake.
2. **Settings → Webhooks**: add `track_updated` → `https://YOUR-DOMAIN/api/shippo/webhook?token=YOUR_SHIPPO_WEBHOOK_TOKEN`. The app re-reads tracking from Shippo's API instead of trusting the webhook body, so a forged request can't mark anything delivered.
3. Before going live, add a payment method in Shippo. Live labels bill your Shippo account.

### Email notifications (optional, recommended)
1. Sign up at resend.com, verify your domain, and create an API key.
2. Set `RESEND_API_KEY` and `EMAIL_FROM` (for example `MerchBabes <alerts@yourdomain.com>`).
3. People get emailed when: someone offers on their want or claims their drop; their offer or claim is accepted; an order is paid (hero: ship it); a label is bought; the carrier marks it delivered (fan: confirm it); they're paid out; an order is refunded or cancelled; and on new order messages. Admins get disputes, chargebacks, and failed payouts or refunds.
4. Until you have a domain, Resend's test sender only delivers to your own email.

### 4. Vercel
1. Push this folder to a new GitHub repo, then import it in Vercel.
2. Add every variable from `.env.example` under **Settings → Environment Variables**. `CRON_SECRET` and `SHIPPO_WEBHOOK_TOKEN` are any long random strings you make up.
3. Deploy. `vercel.json` schedules the daily job at 09:00 UTC. Vercel's free plan allows one run a day, which is enough.

### Local development
```bash
npm install
cp .env.example .env.local   # fill it in
npm run dev
npm run stripe:listen        # in a second terminal, needs the Stripe CLI
```

---

## Test the whole flow (test mode)

1. Sign in as **Account A** (a hero) and go to **My Pass → Set up payouts**. In Stripe's test onboarding, use the test values Stripe shows (SSN `000-00-0000`, routing `110000000`, account `000123456789`).
2. Sign in as **Account B** (a fan) in another browser and post a want.
3. As A, offer on it. As B, accept the offer, enter an address, and pay with card `4242 4242 4242 4242`, any future date, any CVC.
4. As A, save a ship-from address, pick a package, and **Buy label**. Download the PDF.
5. Test labels don't produce real carrier scans. To simulate delivery, run this in the Supabase SQL editor:
   ```sql
   update orders set status = 'delivered', delivered_at = now() where id = 'ORDER-ID';
   ```
6. As B, tap **It's in my hands**. Check Stripe → Connect → the hero's account for the transfer.
7. Repeat with **Report a problem**, then resolve it from `/admin`.
8. Trigger the cron by hand: `curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR-DOMAIN/api/cron`.

### Database rule tests
`supabase/tests/run.sh` runs 282 checks (who can read, write, accept, release and see addresses) against a **throwaway** local Postgres 16. Never run it against your Supabase project: it drops and recreates a database.

---

## What's where

| Path | What it does |
|---|---|
| `supabase/migrations/` | Tables, row-level security, and the atomic `accept_offer` / `accept_claim` / `close_order` / `mark_released` functions |
| `src/lib/orders.ts` | Release, refund and cancel: every money move |
| `src/app/api/stripe/webhook` | Payment confirmed, dashboard refunds, chargebacks, payout readiness |
| `src/app/api/shippo/webhook` + `src/lib/tracking.ts` | Tracking updates |
| `src/app/api/cron` | Deadlines, auto-release, retries |
| `src/app/actions/` | Every form submission. Each re-checks who's asking. |
| `src/app/orders/[id]` | Address, payment, label, confirm, report: one page per order |
| `/admin` | Disputes, stuck payouts, alerts |

## One show, one page
Ticketmaster's feed often lists one show twice, usually the box office and a resale copy. `src/lib/sameShow.ts` decides what counts as the same show: same date, same start time, same venue, same headliner. Early and late sets, and each night of a run, keep their own pages.
- **New ones:** the import (`/api/import/catalog`) joins a second listing to the page we already have when it can compare the two. If the first listing is missing that day (postponed, out of range), its page and the wants on it are left alone, so a copy can still slip in now and then.
- **Existing ones:** Actions → **List duplicate shows** prints them (read-only). `0021_merge_duplicate_shows.sql` adds the same list in the database, `merge_duplicate_shows()` to join them, and `undo_show_merge()` to put a merge back. Nothing is joined until someone runs that.

## Safety and legal
- **Report this listing** on every want and drop. Reports go to `/admin`, where you can remove the listing, suspend the poster (the database then blocks them from posting, messaging, or starting orders, and takes their live listings down), or dismiss it.
- **Terms, Privacy and House rules** pages are linked in the footer and at sign-in. They're a starting template, not legal advice. Set `NEXT_PUBLIC_OPERATOR_NAME`, `NEXT_PUBLIC_CONTACT_EMAIL` and `NEXT_PUBLIC_GOVERNING_STATE`, and have a lawyer review them before taking real payments.

## Not in 5a
- **Shows & Cons, Bands, Venues, venue-pickup preorders**: ported in 5b and 5c. The artifact board keeps running until then.
- **Email on want and drop thread messages.** Order threads email the other person; listing threads don't yet.
- **Client-side photo resizing.** Uploads are capped at 5 MB.
- **Rate limiting** beyond what Supabase and Vercel provide.
- **International shipping.** US addresses only.

## Before taking real money
MerchBabes is the merchant of record: you're responsible for refunds, chargebacks and customer support. Sales tax and payout tax reporting depend on where you and your users are. Stripe Connect can file 1099s for Express accounts once you turn that on, but marketplace sales-tax rules vary by state. This isn't legal or tax advice. Talk to an accountant before switching Stripe to live mode.
