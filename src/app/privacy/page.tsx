import Link from 'next/link';
import { LegalPage, OPERATOR, CONTACT } from '@/components/Legal';
import { paymentsOn } from '@/lib/settings';

export const metadata = { title: 'Privacy · MerchBabes' };

/** Keep this in step with what the site actually does. If you add a service or start collecting something new, add it here. */
export default async function Privacy() {
  const pay = await paymentsOn();
  return (
    <LegalPage title="Privacy policy">
      <p>This explains what {OPERATOR} (“MerchBabes,” “we”) collects when you use MerchBabes, why, who can see it, and who else handles it. Questions or requests: {CONTACT}.</p>

      <h2>The short version</h2>
      <ul>
        <li>The shows you’re going to are private. Other people see you on a show’s page only if you offer to grab merch there, and only until the show is over.</li>
        <li>We don’t run ads, we don’t sell your information, and we don’t use tracking or advertising cookies.</li>
        <li>You can hide your profile or delete your account yourself, in <Link href="/me/settings#privacy">Settings</Link>.</li>
      </ul>

      <h2>What we collect</h2>
      <ul>
        <li><b>Account:</b> your email address. If you sign in with Google, your name and profile photo from Google.</li>
        <li><b>Profile:</b> your handle, display name, photos, tagline, about, home metro and Instagram handle if you add them, the bands you follow, the people you follow, and when you confirmed you’re 18 or older.</li>
        <li><b>Shows:</b> shows you mark as going, and whether you offered to grab merch. If you link Pit Log, the shows in your Pit Log history.</li>
        <li><b>What you post and do:</b> wants, drops, offers, claims, asks, deals, messages, photo checks, reviews, reports, blocks, saved searches, merch-table prices and sold-out reports.</li>
        {pay && <li><b>Orders and shipping:</b> what you bought or sold, prices, tracking numbers, the shipping address you enter for an order, and a hero’s ship-from address. We never see or store card or bank numbers; Stripe collects those directly.</li>}
        <li><b>Phone alerts and calendar:</b> if you turn on phone alerts, the delivery address your browser gives us for them. If you use the calendar feed, a private link for it.</li>
        <li><b>Usage:</b> which pages you open while signed in, counted per day and kept 90 days. Signed-out visits are counted with a random ID kept in your browser, which isn’t linked to you. Error reports from your browser if a page breaks, kept 30 days.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To run the board: show listings, start and track deals, and send the notices you choose (bell, phone, email). You choose these per kind in <Link href="/me/settings#notifications">Settings</Link>, and every email has an unsubscribe link.</li>
        <li>To keep people safe: messages in deal threads are checked automatically for common scam phrases (like asking for gift cards or payment up front), so we can warn the other person. The board admin can read a thread when a problem is reported or to enforce the <Link href="/rules">House rules</Link>.</li>
        <li>To see how the site is used and fix what breaks.</li>
      </ul>

      <h2>Who sees what</h2>
      <ul>
        <li><b>Anyone:</b> your handle, display name, photos, tagline, about, home metro, Instagram handle, the bands you follow, your listings, reviews, reputation and completed merch runs.</li>
        <li><b>Shows you’re going to:</b> only you. If you offer to grab merch at a show, signed-in members see that on that show’s page until it’s over. Past shows appear on your profile only if you turn on “Show my past shows.”</li>
        <li><b>Deal threads:</b> only the two people in the deal and the board admin.</li>
        <li><b>Your email:</b> never shown to other members.</li>
        <li><b>Hidden profile:</b> if you hide your profile, it shows only your handle and you drop out of people search.</li>
      </ul>

      <h2>Services that handle your information</h2>
      <p>Each one gets only what it needs to do its job:</p>
      <ul>
        <li><b>Supabase:</b> database, sign-in and photo storage.</li>
        <li><b>Google Firebase and Google Cloud:</b> hosting. <b>Google</b> also handles sign-in if you choose “Continue with Google.”</li>
        <li><b>Resend:</b> sends email, including sign-in links.</li>
        <li><b>hCaptcha</b> (Intuition Machines): checks that email sign-ins come from a person. It runs on the sign-in page, collects information about your device and browser, and sets its own cookies under its own privacy policy.</li>
        <li><b>Your browser’s push service</b> (from Google, Apple or Mozilla, depending on your browser) delivers phone alerts if you turn them on.</li>
        <li><b>Pit Log</b> (thepitlog.com), only if you link it: we match your account by email and sync upcoming shows both ways.</li>
        {pay && <li><b>Stripe:</b> payments and payouts. <b>Shippo:</b> shipping labels and tracking.</li>}
      </ul>
      <p>Show dates and ticket links come from Ticketmaster, and band bios and photos from Wikipedia and Wikimedia Commons. We send those services band and show names, never your information.</p>

      <h2>Cookies and browser storage</h2>
      <p>We use cookies only to keep you signed in. hCaptcha sets its own cookies on the sign-in page. Your browser also stores a few things for the site itself: the random visit-counter ID, whether you closed the site banner, and your show-night shopping list. There are no advertising or tracking cookies.</p>

      <h2>Your choices and rights</h2>
      <ul>
        <li>Change what you share on your profile in <Link href="/me/edit">Edit profile</Link>, and your privacy switches in <Link href="/me/settings#privacy">Settings</Link>.</li>
        <li>Turn notices off by kind, turn off phone alerts, or unlink Pit Log in <Link href="/me/settings">Settings</Link>.</li>
        <li>Delete your account in <Link href="/me/settings#delete">Settings</Link>.</li>
        <li>To get a copy of your data, correct something you can’t edit yourself, or ask any other privacy question, email {CONTACT}. Depending on where you live, you may have legal rights to access, correct or delete your information, and we honor those requests for everyone.</li>
      </ul>

      <h2>Keeping and deleting data</h2>
      <p>We keep your information while your account is open. When you delete your account, we remove your profile, listings, follows, shows, alerts and photos. If you’ve completed deals, the other person keeps their record of each deal and its thread, shown under “Deleted account,” and we keep deal records as long as the law {pay ? 'and payment providers require' : 'requires'}. Usage counts are kept 90 days and error reports 30 days. Backups held by our providers roll off on their own schedule.</p>

      <h2>Age</h2>
      <p>MerchBabes is for people 18 and older, and it isn’t directed to children. If we learn that someone under 18 has an account, we’ll delete it.</p>

      <h2>Changes</h2>
      <p>We’ll post changes on this page with a new date above. If a change is significant, we’ll also tell members by email or with a notice on the site.</p>
    </LegalPage>
  );
}
