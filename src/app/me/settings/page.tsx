import Link from 'next/link';
import { db, requireUser } from '@/lib/supabase/server';
import { isAdmin } from '@/lib/supabase/admin';
import { refreshPayoutStatus } from '@/lib/payouts';
import { saveShipFrom } from '@/app/actions/orders';
import { openStripeDashboard, startPayouts } from '@/app/actions/payouts';
import { signOut } from '@/app/actions/auth';
import { paymentsOn } from '@/lib/settings';
import { AddressFields, Banner } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { MeTabs } from '@/components/MeTabs';
import { PushToggle } from '@/components/PushToggle';
import { setDigest } from '@/app/actions/profile';
import { connectPitlog, disconnectPitlog, resyncPitlog } from '@/app/actions/pitlog';
import { pitlogReady } from '@/lib/pitlog';

export const metadata = { title: 'Settings · MerchBabes' };

export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/me/settings');
  const sp = await searchParams;
  if (sp.payouts === 'done') await refreshPayoutStatus(user.id).catch(() => false);
  const s = await db();
  const [{ data: pay }, { data: from }, { data: hasAcct }, payOn, adminUser, { data: prof }] = await Promise.all([
    s.from('profiles').select('payouts_ready').eq('id', user.id).single(),
    s.from('ship_from').select('*').eq('owner_id', user.id).maybeSingle(),
    s.rpc('has_stripe_account'),
    paymentsOn(),
    isAdmin(user.id),
    s.from('profiles').select('handle').eq('id', user.id).single(),
  ]);
  const { data: dg } = await s.from('profiles').select('email_digest').eq('id', user.id).maybeSingle();
  const digestOn = (dg as { email_digest?: boolean } | null)?.email_digest !== false;
  const { data: pl } = await s.from('pitlog_links').select('pitlog_handle,linked_at').eq('user_id', user.id).maybeSingle();
  return (
    <div className="wrap page" style={{ maxWidth: 900 }}>
      <MeTabs on="settings" admin={adminUser} />
      <h1>Settings</h1>
      <Banner sp={sp} />
      {sp.payouts === 'retry' && <div className="banner err">The Stripe link expired. Start again below.</div>}

      <section className="panel" id="account">
        <h2>Account</h2>
        <div className="kv">
          <div><span>Signed in as</span><b style={{ overflowWrap: 'anywhere' }}>{user.email ?? 'Google account'}</b></div>
          <div><span>Profile link</span><b><Link href={`/u/${prof?.handle}`} style={{ color: 'var(--ember)' }}>merchbabes.com/u/{prof?.handle}</Link></b></div>
        </div>
        <p className="faint" style={{ margin: 0, fontSize: 13 }}>Your email is never shown on your profile. Change your handle, name and photos under <Link href="/me/edit" style={{ color: 'var(--ember)' }}>Edit</Link>.</p>
        <div className="row">
          <Link className="btn ghost sm" href="/notifications">Notifications</Link>
          <Link className="btn ghost sm" href="/rules">House rules</Link>
          <form action={signOut} style={{ marginLeft: 'auto' }}><button className="btn ghost sm" type="submit">Sign out</button></form>
        </div>
      </section>

      <section className="panel" id="alerts">
        <h2>Phone alerts</h2>
        <p className="dim" style={{ margin: 0 }}>Offers, messages, deal updates, asks, and wants at shows you’re going to, as alerts on this phone or computer. Set it up on each device you use.</p>
        <PushToggle />
      </section>

      <section className="panel" id="email">
        <h2>Email</h2>
        <p className="dim" style={{ margin: 0 }}>Offers, messages and deal updates are emailed right away. Everything else in your bell (new tour dates and drops for bands you follow, matches, show reminders) comes as one morning email, only on days something happened.</p>
        <div className="row"><span className={`st ${digestOn ? 'released' : 'cancelled'}`}>Morning email {digestOn ? 'on' : 'off'}</span>
          <form action={setDigest.bind(null, !digestOn)}><SubmitButton className="btn ghost sm" pendingText="…">{digestOn ? 'Turn off' : 'Turn on'}</SubmitButton></form></div>
      </section>

      <section className="panel" id="pitlog">
        <h2>Pit Log</h2>
        {pl ? <>
          <p style={{ margin: 0 }}><b style={{ color: 'var(--emerald)' }}>Linked</b>{pl.pitlog_handle ? <> to <span className="mono">@{pl.pitlog_handle}</span></> : null}. Upcoming shows you log in Pit Log mark you going here, shows you’re going to here land in your Pit Log, and your past shows appear (folded away) on your profile.</p>
          <p className="faint" style={{ margin: 0, fontSize: 13 }}>Only the show listing crosses over: date, bands, venue and city. Your crew, notes, photos and “maybe” shows stay in Pit Log.</p>
          <div className="row">
            <form action={resyncPitlog}><SubmitButton className="btn ghost sm" pendingText="Syncing…">Sync everything again</SubmitButton></form>
            <form action={disconnectPitlog}><SubmitButton className="btn ghost sm" pendingText="…">Unlink Pit Log</SubmitButton></form>
          </div>
        </> : <>
          <p className="dim" style={{ margin: 0 }}>Use thepitlog.com to track your concerts? Link it and your upcoming shows sync both ways, so heroes and fans heading to the same shows can find you here.</p>
          <p className="faint" style={{ margin: 0, fontSize: 13 }}>Both accounts need the same email ({user.email}). Only show listings cross over, never your crew, notes or photos.</p>
          {pitlogReady() ? <form action={connectPitlog}><SubmitButton pendingText="Linking…">Connect Pit Log</SubmitButton></form> : <p className="faint" style={{ margin: 0, fontSize: 13 }}>Coming soon.</p>}
        </>}
      </section>

      <section className="panel" id="payouts">
        <h2>Payouts</h2>
        {!payOn ? <p className="dim" style={{ margin: 0 }}><b style={{ color: 'var(--fg)' }}>Not needed during the beta.</b> Right now fans and heroes pay each other directly, so you can offer and post drops without setting anything up. When held payments turn on, you’ll set up payouts here.</p>
        : pay?.payouts_ready ? <>
          <p style={{ margin: 0 }}><b style={{ color: 'var(--emerald)' }}>Ready.</b> You can offer on wants and post drops. Money lands in your Stripe account when fans confirm delivery.</p>
          <form action={openStripeDashboard}><SubmitButton className="btn ghost" pendingText="Opening…">Open Stripe dashboard</SubmitButton></form>
        </> : <>
          <p className="dim" style={{ margin: 0 }}>Heroes get paid through Stripe. Setup takes a few minutes: your name, date of birth, the last 4 of your SSN, and a bank account. MerchBabes never sees your bank details.</p>
          <form action={startPayouts}><SubmitButton pendingText="Opening Stripe…">{hasAcct ? 'Finish payout setup' : 'Set up payouts'}</SubmitButton></form>
          {hasAcct && <p className="faint" style={{ margin: 0, fontSize: 13 }}>Already finished? Stripe may still be verifying. This updates automatically.</p>}
        </>}
      </section>

      <section className="panel" id="ship-from">
        <h2>Ship-from address</h2>
        <p className="dim" style={{ margin: 0 }}>Used as the return address on labels you buy as a hero. Fans see only your city and state.</p>
        <form action={saveShipFrom.bind(null, '/me/settings#ship-from')} style={{ display: 'grid', gap: 12 }}>
          <AddressFields prefix="me-" d={from ?? undefined} />
          <div><SubmitButton className="btn ghost" pendingText="Saving…">Save address</SubmitButton></div>
        </form>
      </section>

    </div>
  );
}
