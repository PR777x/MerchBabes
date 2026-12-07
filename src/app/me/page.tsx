import Link from 'next/link';
import { db, requireUser } from '@/lib/supabase/server';
import { isAdmin } from '@/lib/supabase/admin';
import { refreshPayoutStatus } from '@/lib/payouts';
import { updateProfile, saveLook } from '@/app/actions/profile';
import { followFromForm, unfollow } from '@/app/actions/follows';
import { saveShipFrom } from '@/app/actions/orders';
import { openStripeDashboard, startPayouts } from '@/app/actions/payouts';
import { signOut } from '@/app/actions/auth';
import { loadProfile } from '@/lib/profile';
import { dateRange, todayISO } from '@/lib/shows';
import { paymentsOn } from '@/lib/settings';
import { AddressFields, Banner, Rep } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { ImageCropper } from '@/components/ImageCropper';
import { CityList, ProfileBanner, RingAvatar, Swatches } from '@/components/ProfileBits';

export const metadata = { title: 'My Pass · MerchBabes' };
type Going = { can_grab: boolean; shows: { id: string; name: string; starts_on: string; ends_on: string | null; venue: string; city: string; status: string } | null };

export default async function Me({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/me');
  const sp = await searchParams;
  if (sp.payouts === 'done') await refreshPayoutStatus(user.id).catch(() => false);
  const s = await db();
  const [p, { data: pay }, { data: r }, { data: from }, { data: hasAcct }, payOn, adminUser, follows, going] = await Promise.all([
    loadProfile(s, 'id', user.id),
    s.from('profiles').select('payouts_ready').eq('id', user.id).single(),
    s.from('reputation').select('hero_points,fan_points').eq('id', user.id).maybeSingle(),
    s.from('ship_from').select('*').eq('owner_id', user.id).maybeSingle(),
    s.rpc('has_stripe_account'),
    paymentsOn(),
    isAdmin(user.id),
    s.from('follows').select('artist').eq('user_id', user.id).order('artist'),
    s.from('show_going').select('can_grab,shows(id,name,starts_on,ends_on,venue,city,status)').eq('user_id', user.id),
  ]);
  if (!p) return null;
  const hero = r?.hero_points ?? 0, fan = r?.fan_points ?? 0;
  const t = todayISO();
  const myShows = ((going.data ?? []) as unknown as Going[]).filter((g) => g.shows && g.shows.status !== 'removed' && (g.shows.ends_on ?? g.shows.starts_on) >= t)
    .sort((a, b) => a.shows!.starts_on.localeCompare(b.shows!.starts_on));
  const v2 = 'about' in p; // the profile-customization database update has run

  return (
    <div className="wrap page" style={{ maxWidth: 900 }}>
      <section className="passhead">
        <ProfileBanner p={p} />
        <div className="passhead-row">
          <RingAvatar p={p} size={88} />
          <div style={{ minWidth: 0, display: 'grid', gap: 4 }}>
            <span className="mono faint">Backstage pass</span>
            <h1 style={{ fontSize: 'clamp(34px,6vw,56px)', overflowWrap: 'anywhere' }}>{p.display_name || `@${p.handle}`}</h1>
            <div className="row"><Rep points={hero + fan} /><span className="mono dim">{hero} hero pts · {fan} fan pts</span></div>
          </div>
        </div>
        <div className="row">
          <Link className="btn ghost sm" href={`/u/${p.handle}`}>View public profile</Link>
          <Link className="btn ghost sm" href="/orders">My orders</Link>
          {adminUser && <Link className="btn ghost sm" href="/admin">Admin dashboard</Link>}
          <form action={signOut} style={{ marginLeft: 'auto' }}><button className="btn ghost sm" type="submit">Sign out</button></form>
        </div>
      </section>
      <Banner sp={sp} />
      {sp.payouts === 'retry' && <div className="banner err">The Stripe link expired. Start again below.</div>}

      <section className="panel" id="shows">
        <div className="row" style={{ justifyContent: 'space-between' }}><h2>Your shows</h2><Link className="btn ghost sm" href="/shows">Find shows</Link></div>
        {going.error ? <p className="dim" style={{ margin: 0 }}>Shows turn on after the latest database update.</p>
          : myShows.length ? <div className="list">{myShows.map((g) => (
            <Link key={g.shows!.id} className="li" href={`/shows/${g.shows!.id}`}>
              <div style={{ minWidth: 0 }}><div className="t">{g.shows!.name}</div><div className="s">{g.shows!.venue} · {g.shows!.city} · {dateRange(g.shows!)}</div></div>
              {g.shows!.status === 'cancelled' ? <span className="st cancelled">Cancelled</span> : g.can_grab ? <span className="st planned">Can grab</span> : <span className="st accepted">Going</span>}
            </Link>))}</div>
          : <p className="dim" style={{ margin: 0 }}>Nothing coming up. Find a show and tap “I’m going” so heroes and fans heading there can find you.</p>}
      </section>

      <section className="panel" id="look">
        <h2>Your look</h2>
        <form action={saveLook} style={{ display: 'grid', gap: 18 }}>
          <div className="look-grid">
            <ImageCropper name="avatar" outW={512} aspect={1} round current={p.avatar_url} label="Avatar" removeName="avatar_remove" />
            {v2 && <ImageCropper name="banner" outW={1500} aspect={3} current={p.banner_url} label="Banner photo · 3:1" removeName="banner_remove" />}
          </div>
          {v2 ? <>
            <div className="f"><span className="mono dim" style={{ fontSize: 11 }}>Banner color · shows when there’s no banner photo</span><Swatches name="banner_style" value={p.banner_style ?? 'ember'} kind="banner" /></div>
            <div className="f"><span className="mono dim" style={{ fontSize: 11 }}>Accent · your avatar ring and name</span><Swatches name="accent" value={p.accent ?? 'ember'} kind="accent" /></div>
          </> : <p className="faint" style={{ margin: 0, fontSize: 13 }}>Banners and accent colors turn on after the latest database update.</p>}
          <div><SubmitButton pendingText="Saving…">Save look</SubmitButton></div>
        </form>
      </section>

      <section className="panel" id="about">
        <h2>About you</h2>
        <form action={updateProfile} style={{ display: 'grid', gap: 12 }}>
          <div className="two">
            <label className="f"><span>Display name</span><input className="inp" id="display_name" name="display_name" defaultValue={p.display_name} maxLength={60} /></label>
            <label className="f"><span>Handle</span><input className="inp" id="handle" name="handle" defaultValue={p.handle} pattern="[a-z0-9_]{3,24}" required /></label>
          </div>
          <label className="f"><span>Tagline · one line under your name</span><input className="inp" id="bio" name="bio" defaultValue={p.bio} maxLength={200} placeholder="Barricade or bust. Philly area." /></label>
          <div className="two">
            <label className="f"><span>Home metro · used for show distances</span><input className="inp" id="home_metro" name="home_metro" list="cities" defaultValue={p.home_metro} maxLength={60} placeholder="Philadelphia, PA" /></label>
            {v2 && <label className="f"><span>Instagram handle</span><input className="inp" id="instagram" name="instagram" defaultValue={p.instagram} maxLength={40} placeholder="@yourhandle" /></label>}
          </div>
          {v2 && <label className="f"><span>About · your profile blurb</span><textarea className="inp" id="about" name="about" defaultValue={p.about} maxLength={800} rows={5} placeholder="First show, favorite venue, what you collect, the merch you’re still hunting…" /></label>}
          <div><SubmitButton className="btn ghost" pendingText="Saving…">Save profile</SubmitButton></div>
        </form>
        <CityList />
      </section>

      {!follows.error && <section className="panel" id="bands">
        <h2>Bands you follow</h2>
        <p className="dim" style={{ margin: 0 }}>They show on your profile, and new wants, drops and shows for them land in your bell.</p>
        {!!follows.data?.length && <div className="chips">{(follows.data as { artist: string }[]).map((f) => (
          <form key={f.artist} action={unfollow.bind(null, f.artist, '/me#bands')} className="chip-form">
            <span>{f.artist}</span><button type="submit" aria-label={`Unfollow ${f.artist}`}>×</button>
          </form>))}</div>}
        <form action={followFromForm.bind(null, '/me#bands')} className="row">
          <label className="sr-only" htmlFor="follow-artist">Artist</label>
          <input className="inp" id="follow-artist" name="artist" maxLength={80} placeholder="Add an artist, e.g. Spiritbox" style={{ flex: '1 1 220px' }} required />
          <SubmitButton className="btn ghost sm" pendingText="…">Follow</SubmitButton>
        </form>
      </section>}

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
        <form action={saveShipFrom.bind(null, '/me')} style={{ display: 'grid', gap: 12 }}>
          <AddressFields prefix="me-" d={from ?? undefined} />
          <div><SubmitButton className="btn ghost" pendingText="Saving…">Save address</SubmitButton></div>
        </form>
      </section>

      <form action={signOut}><button className="btn ghost" type="submit">Sign out</button></form>
    </div>
  );
}
