import Link from 'next/link';
import { db, requireUser } from '@/lib/supabase/server';
import { refreshPayoutStatus } from '@/lib/payouts';
import { updateProfile } from '@/app/actions/listings';
import { saveShipFrom } from '@/app/actions/orders';
import { openStripeDashboard, startPayouts } from '@/app/actions/payouts';
import { AddressFields, Banner, Rep } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { paymentsOn } from '@/lib/settings';

export default async function Me({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/me');
  const sp = await searchParams;
  if (sp.payouts === 'done') await refreshPayoutStatus(user.id).catch(() => false);
  const s = await db();
  const [{ data: p }, { data: r }, { data: from }, { data: hasAcct }, pay] = await Promise.all([
    s.from('profiles').select('handle,display_name,bio,home_metro,payouts_ready').eq('id', user.id).single(),
    s.from('reputation').select('hero_points,fan_points').eq('id', user.id).maybeSingle(),
    s.from('ship_from').select('*').eq('owner_id', user.id).maybeSingle(),
    s.rpc('has_stripe_account'),
    paymentsOn(),
  ]);
  const hero = r?.hero_points ?? 0, fan = r?.fan_points ?? 0;
  return (
    <div className="wrap page" style={{ maxWidth: 900 }}>
      <span className="mono faint">Backstage pass</span>
      <h1>{p?.display_name || `@${p?.handle}`}</h1>
      <div className="row"><Rep points={hero + fan} /><span className="mono dim">{hero} hero pts · {fan} fan pts</span><Link className="btn ghost sm" href={`/u/${p?.handle}`}>View public profile</Link></div>
      <Banner sp={sp} />
      {sp.payouts === 'retry' && <div className="banner err">The Stripe link expired. Start again below.</div>}

      <section className="panel" id="payouts">
        <h2>Payouts</h2>
        {!pay ? <p className="dim" style={{ margin: 0 }}><b style={{ color: 'var(--fg)' }}>Not needed during the beta.</b> Right now fans and heroes pay each other directly, so you can offer and post drops without setting anything up. When held payments turn on, you’ll set up payouts here.</p>
        : p?.payouts_ready ? <>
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
        <form action={saveShipFrom.bind(null, '/me')} style={{ display: 'grid', gap: 12 }}>
          <AddressFields prefix="me-" d={from ?? undefined} />
          <div><SubmitButton className="btn ghost" pendingText="Saving…">Save address</SubmitButton></div>
        </form>
      </section>

      <section className="panel">
        <h2>Profile</h2>
        <form action={updateProfile} style={{ display: 'grid', gap: 12 }}>
          <div className="two">
            <label className="f"><span>Handle</span><input className="inp" id="handle" name="handle" defaultValue={p?.handle} pattern="[a-z0-9_]{3,24}" required /></label>
            <label className="f"><span>Display name</span><input className="inp" id="display_name" name="display_name" defaultValue={p?.display_name} maxLength={60} /></label>
          </div>
          <label className="f"><span>Home metro</span><input className="inp" id="home_metro" name="home_metro" defaultValue={p?.home_metro} maxLength={60} placeholder="Lansdale, PA" /></label>
          <label className="f"><span>Bio</span><input className="inp" id="bio" name="bio" defaultValue={p?.bio} maxLength={200} /></label>
          <div><SubmitButton className="btn ghost" pendingText="Saving…">Save profile</SubmitButton></div>
        </form>
      </section>
      <Link href="/orders" className="mono" style={{ color: 'var(--ember)' }}>My orders →</Link>
    </div>
  );
}
