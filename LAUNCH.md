# Launch checklist

The code side of the launch review is done. These steps need a person.

## Before you announce anything

- [x] **Paste `supabase/migrations/0018_launch_privacy.sql`** into Supabase → SQL Editor → Run. Done December 14, 2026.
- [x] **Legal name.** `NEXT_PUBLIC_OPERATOR_NAME` in `apphosting.yaml` is Patrick Reeves for now. Change it to the LLC's exact registered name once the LLC exists.
- [ ] **Make sure support@merchbabes.com gets mail.** It's the address for privacy requests, disputes and legal notices. Send it a test from a personal account.
- [ ] **Have a lawyer read** `/terms`, `/privacy` and `/rules`. They're a solid plain-language start, not legal advice.

## Email delivery

- [ ] In Resend, confirm merchbabes.com is **verified** (SPF and DKIM records added in DNS).
- [ ] Add a **DMARC** record. A safe start: `_dmarc.merchbabes.com  TXT  "v=DMARC1; p=none; rua=mailto:support@merchbabes.com"`. Tighten to `p=quarantine` after a few clean weeks.
- [ ] Send yourself a sign-in link and a notice, and check that they land in the inbox, not spam. In Gmail, "Show original" should say SPF, DKIM and DMARC: PASS.
- [ ] Every email now carries a one-click unsubscribe header and link (`/api/unsubscribe`). Click one in a test email to see it work.

## Google sign-in

- [ ] In Google Cloud → Google Auth Platform → **Branding**, set the app name, home page, privacy policy (`https://merchbabes.com/privacy`) and terms links. Keep **Audience** set to *In production*.
- [ ] **Google's own button** (so Google's screen names merchbabes.com, not the Supabase address):
  1. Google Auth Platform → **Clients** → open the Web client whose ID matches Supabase → Auth → Providers → Google → Client ID.
  2. Under **Authorized JavaScript origins**, add `https://merchbabes.com` (and `https://www.merchbabes.com` if the site answers there). Save.
  3. Put that Client ID in `apphosting.yaml` as `GOOGLE_CLIENT_ID` (the commented lines are there) and push. It's public, not a secret. Never put the client *secret* anywhere in this repo.
  4. Sign in with Google on your phone and check the screen says merchbabes.com.
  Without the ID, the sign-in page keeps the old redirect button. If Google's script is blocked, the page falls back to it too.
- [ ] Optional: submit for brand verification (Verification Center) so Google shows the MerchBabes name and logo.

## A board that isn't empty

- [ ] Before launch, post **15–25 real wants** for big upcoming shows in the Philly area: yours, and friends who really want the merch. Real people only. Fake accounts and fake listings break the House rules.
- [ ] Get a handful of friends who are going to shows to tap **"Going, and I can grab merch"** on those shows.
- [ ] Launch in **one scene first** (one city, one genre community). Post where those fans already are, and come back to the same places each week.

## Dress rehearsal at a real show

Run one complete deal with a friend at a real venue, on phone data:

- [ ] Fan posts a want; hero taps "Going, and I can grab merch"; hero offers; fan accepts.
- [ ] Hero sends a photo check from the merch line; fan approves it.
- [ ] Hero logs a merch-table price and a sold-out size on the show page.
- [ ] Hand-off: fan shows the 4-digit code, hero types it in, deal completes. Try it with weak signal.
- [ ] Both leave reviews. Check the phone alerts and the morning email arrived.
- [ ] Note anything slow or confusing and fix it before launch.

## Data sources

- **Ticketmaster** (show dates and ticket links). Their API terms (General Terms of Use, updated June 27, 2023):
  - Explain your data practices in a privacy policy: done on `/privacy`.
  - Remove any event content within **24 hours** if its owner asks. If you get a request, hide the show from Admin.
  - Keep event data only "for reasonable periods" to run the service. Upcoming shows plus past shows that people use for history is a reasonable reading; don't build a long-term archive beyond that.
  - They bar deriving revenue "from the use or provision of the Ticketmaster API." The board is free in beta. **Before you turn on fees,** read the terms again and consider asking Ticketmaster's developer support whether your use is fine.
  - Don't present the site as a ticket seller or a replacement for Ticketmaster; the ticket links send people to them.
- **Deezer: removed.** Their developer terms (updated October 27, 2026) allow only approved, private, non-commercial use, forbid keeping copies of their content, and forbid linking an artist's name or image to a product or business. Band photos now come from Wikimedia Commons (free licenses, credited on each band page). Existing Deezer photos are hidden right away and cleared by the next daily import.
- **Wikipedia / Wikimedia Commons:** bios are credited "From Wikipedia · CC BY-SA" with a link; photos link to their Commons page, which lists the author and license.
