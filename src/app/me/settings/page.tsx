import Link from 'next/link';
import { db, requireUser } from '@/lib/supabase/server';
import { isAdmin } from '@/lib/supabase/admin';
import { refreshPayoutStatus } from '@/lib/payouts';
import { saveShipFrom } from '@/app/actions/orders';
import { openStripeDashboard, startPayouts } from '@/app/actions/payouts';
import { signOut } from '@/app/actions/auth';
import { deleteAccount, savePrivacy } from '@/app/actions/account';
import { paymentsOn } from '@/lib/settings';
import { AddressFields, Banner } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { MeTabs } from '@/components/MeTabs';
import { PushToggle } from '@/components/PushToggle';
import { resetCalendar, saveNotifyPrefs } from '@/app/actions/profile';
import { NotifyGrid } from '@/components/NotifyGrid';
import { CATS, prefFor, type Cat, type Pref, type Prefs } from '@/lib/prefs';
import { removeSearch, saveSearch } from '@/app/actions/searches';
import { unblockUser } from '@/app/actions/deals';
import { describe, type Saved } from '@/lib/searches';
import { calToken } from '@/lib/cal';
import { env } from '@/lib/env';
import { people } from '@/lib/people';
import { SIZES } from '@/components/ui';
import { CopyField } from '@/components/CopyField';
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
  const [{ data: dg }, { data: np, error: npErr }] = await Promise.all([
    s.from('profiles').select('email_digest').eq('id', user.id).maybeSingle(),
    s.from('notify_prefs').select('prefs').eq('user_id', user.id).maybeSingle(),
  ]);
  // No saved choices yet: start from the defaults, keeping the old "morning email off" if they'd set it.
  const legacy: Prefs = (dg as { email_digest?: boolean } | null)?.email_digest === false ? { shows: { e: false }, bands: { e: false }, matches: { e: false }, people: { e: false }, news: { e: false } } : {};
  const mine = (np?.prefs as Prefs | undefined) ?? legacy;
  const grid = Object.fromEntries(CATS.map((c) => [c.key, prefFor(mine, c.key)])) as Record<Cat, Pref>;
  const [{ data: searches }, { data: blocked }, cal] = await Promise.all([
    s.from('saved_searches').select('id,artist,words,size,max_cents,kind').eq('user_id', user.id).order('created_at'),
    s.from('blocks').select('blocked,created_at').eq('blocker', user.id).order('created_at', { ascending: false }).limit(200),
    calToken(user.id),
  ]);
  const bp = await people(((blocked ?? []) as { blocked: string }[]).map((b) => b.blocked));
  const calUrl = cal ? `${env.siteUrl}/api/cal/${cal}.ics` : null;
  // Privacy switches (SQL 0018). Missing before it runs.
  const priv = await s.from('profiles').select('history_public,hidden').eq('id', user.id).maybeSingle();
  const pv = priv.error ? null : (priv.data as { history_public: boolean; hidden: boolean } | null);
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

      <section className="panel" id="notifications">
        <h2 id="alerts">Notifications</h2>
        <p className="dim" style={{ margin: 0 }}>Pick how each kind of notice reaches you. Everything you don’t switch Off also shows in your bell. Deal emails and phone alerts go out right away; for the other kinds, email comes as one morning roundup, only on days something happened.</p>
        <form action={saveNotifyPrefs} style={{ display: 'grid', gap: 12 }} id="email">
          <NotifyGrid initial={grid} />
          {npErr && <p className="faint" style={{ margin: 0 }}>Saving choices turns on after the latest database update.</p>}
          <div><SubmitButton className="btn sm" pendingText="Saving…">Save notification choices</SubmitButton></div>
        </form>
        <div className="lbl">Phone alerts on this device</div>
        <p className="faint" style={{ margin: 0, fontSize: 13 }}>Phone alerts only arrive on devices where you’ve turned them on here. Do it once on each phone or computer you use.</p>
        <PushToggle />
      </section>

      <section className="panel" id="searches">
        <h2>Saved searches{searches?.length ? ` · ${searches.length}` : ''}</h2>
        <p className="dim" style={{ margin: 0 }}>Get an alert the moment a matching drop or want goes up, by phone alert, in your bell, and in the morning email. Up to 20.</p>
        {!!searches?.length && <div className="list">{(searches as Saved[]).map((x) => (
          <div key={x.id} className="li"><span style={{ minWidth: 0 }}>{describe(x)}</span><form action={removeSearch.bind(null, x.id)}><SubmitButton className="btn ghost sm" pendingText="…">Remove</SubmitButton></form></div>))}</div>}
        <form action={saveSearch} className="filter-grid" style={{ padding: 0 }}>
          <input type="hidden" name="back" value="/me/settings#searches" />
          <label className="f"><span>Band</span><input className="inp" id="ss-artist" name="artist" maxLength={80} placeholder="Ghost" /></label>
          <label className="f"><span>Words</span><input className="inp" id="ss-words" name="words" maxLength={80} placeholder="longsleeve" /></label>
          <label className="f"><span>Size</span><select className="inp" id="ss-size" name="size" defaultValue=""><option value="">Any size</option>{SIZES.filter((x) => x !== 'None').map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="f"><span>Price up to $</span><input className="inp" id="ss-max" name="max" inputMode="numeric" placeholder="Any" /></label>
          <label className="f"><span>Look for</span><select className="inp" id="ss-kind" name="kind" defaultValue="drops"><option value="drops">Hero drops (to buy)</option><option value="wants">Fan wants (to grab)</option><option value="both">Both</option></select></label>
          <div className="row" style={{ alignSelf: 'end' }}><SubmitButton className="btn sm" pendingText="Saving…">Save search</SubmitButton></div>
        </form>
      </section>

      <section className="panel" id="calendar">
        <h2>Calendar</h2>
        <p className="dim" style={{ margin: 0 }}>Your shows in Google Calendar, Apple Calendar or Outlook, with the hand-offs and asks for each one. Subscribe once and it keeps itself up to date. The link is private; anyone with it can see your shows.</p>
        {calUrl ? <>
          <CopyField value={calUrl} label="Your calendar link" />
          <div className="row">
            <a className="btn sm" href={`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(calUrl.replace(/^https:/, 'webcal:'))}`} target="_blank" rel="noopener">Add to Google Calendar</a>
            <a className="btn ghost sm" href={calUrl.replace(/^https:/, 'webcal:')}>Apple / Outlook</a>
            <form action={resetCalendar}><SubmitButton className="btn ghost sm" pendingText="…">Make a new link</SubmitButton></form>
          </div>
        </> : <p className="faint" style={{ margin: 0 }}>Calendar links turn on after the latest database update.</p>}
      </section>

      <section className="panel" id="blocked">
        <h2>Blocked{blocked?.length ? ` · ${blocked.length}` : ''}</h2>
        <p className="dim" style={{ margin: 0 }}>People you block can’t message you, offer on your wants, claim your drops or ask you to grab, and their listings drop off your board. Block someone from their profile or a deal.</p>
        {blocked?.length ? <div className="list">{(blocked as { blocked: string }[]).map((b) => (
          <div key={b.blocked} className="li"><span>{bp.handles[b.blocked] ? <Link href={`/u/${bp.handles[b.blocked]}`}>{bp.names[b.blocked]}</Link> : 'Someone'}</span><form action={unblockUser.bind(null, b.blocked, '/me/settings#blocked')}><SubmitButton className="btn ghost sm" pendingText="…">Unblock</SubmitButton></form></div>))}</div>
          : <p className="faint" style={{ margin: 0 }}>Nobody blocked.</p>}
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

      <section className="panel" id="privacy">
        <h2>Privacy</h2>
        <p className="dim" style={{ margin: 0 }}>The shows you’re going to are private. Fans see you on a show’s page only when you offer to grab merch there, and only until that show is over.</p>
        {pv ? <form action={savePrivacy} style={{ display: 'grid', gap: 12 }}>
          <label className="row" style={{ gap: 10, alignItems: 'start', flexWrap: 'nowrap' }}><input type="checkbox" name="history_public" defaultChecked={pv.history_public} style={{ marginTop: 4 }} /><span><b>Show my past shows on my profile</b><br /><span className="dim" style={{ fontSize: 13 }}>Shows you went to, including your Pit Log history, once they’re at least two days past. Upcoming shows are never shown.</span></span></label>
          <label className="row" style={{ gap: 10, alignItems: 'start', flexWrap: 'nowrap' }}><input type="checkbox" name="hidden" defaultChecked={pv.hidden} style={{ marginTop: 4 }} /><span><b>Hide my profile</b><br /><span className="dim" style={{ fontSize: 13 }}>Your profile page shows only your handle, you drop out of people search, and you aren’t listed as a hero. Your listings and deals keep working.</span></span></label>
          <div><SubmitButton className="btn ghost" pendingText="Saving…">Save privacy</SubmitButton></div>
        </form> : <p className="faint" style={{ margin: 0, fontSize: 13 }}>Privacy switches turn on after the latest database update.</p>}
      </section>

      <section className="panel" id="ship-from">
        <h2>Ship-from address</h2>
        <p className="dim" style={{ margin: 0 }}>Used as the return address on labels you buy as a hero. Fans see only your city and state.</p>
        <form action={saveShipFrom.bind(null, '/me/settings#ship-from')} style={{ display: 'grid', gap: 12 }}>
          <AddressFields prefix="me-" d={from ?? undefined} />
          <div><SubmitButton className="btn ghost" pendingText="Saving…">Save address</SubmitButton></div>
        </form>
      </section>

      <section className="panel" id="delete">
        <h2>Delete my account</h2>
        <p className="dim" style={{ margin: 0 }}>This removes your profile, listings, follows, shows and photos, and signs you out for good. Finish or cancel any open deals first. If you’ve completed deals, the other person keeps their record of it, shown under “Deleted account.” This can’t be undone.</p>
        <form action={deleteAccount} className="row" style={{ alignItems: 'end' }}>
          <label className="f" style={{ flex: '1 1 220px' }}><span>Type your handle to confirm: {prof?.handle}</span><input className="inp" id="confirm" name="confirm" autoComplete="off" autoCapitalize="none" required /></label>
          <SubmitButton className="btn danger" pendingText="Deleting…">Delete my account</SubmitButton>
        </form>
      </section>

    </div>
  );
}
