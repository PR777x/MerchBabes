import Link from 'next/link';
import { redirect } from 'next/navigation';
import { db, requireUser } from '@/lib/supabase/server';
import { isAdmin } from '@/lib/supabase/admin';
import { setDropStatus, setWantStatus } from '@/app/actions/listings';
import { usd } from '@/lib/format';
import { loadProfile } from '@/lib/profile';
import { dateRange, todayISO } from '@/lib/shows';
import { SubmitButton } from '@/components/SubmitButton';
import { ProfileView } from '@/components/ProfileView';
import { MeTabs } from '@/components/MeTabs';

export const metadata = { title: 'My Pass · MerchBabes' };

/** My Pass opens on your profile exactly as others see it, plus your private to-dos. */
export default async function Me({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/me');
  const sp = await searchParams;
  if (sp.payouts) redirect(`/me/settings?payouts=${encodeURIComponent(String(sp.payouts))}`); // older Stripe return links
  const s = await db();
  const t = todayISO();
  const [p, adminUser, going, { data: myWants }, { data: myDrops }, { data: listed }] = await Promise.all([
    loadProfile(s, 'id', user.id),
    isAdmin(user.id),
    s.from('show_going').select('show_id,shows(starts_on,ends_on,status)').eq('user_id', user.id),
    s.from('wants').select('id,artist,item,status,max_cents,show_date').eq('owner_id', user.id).in('status', ['open', 'claimed']).order('created_at', { ascending: false }).limit(30),
    s.from('drops').select('id,artist,item,status,price_cents,qty').eq('hero_id', user.id).in('status', ['available', 'closed']).order('created_at', { ascending: false }).limit(30),
    s.from('shows').select('id,name,starts_on,ends_on,city,status,going_count').eq('created_by', user.id).neq('status', 'removed').gte('starts_on', t).order('starts_on').limit(20),
  ]);
  if (!p) return null;
  const showIds = ((going.data ?? []) as unknown as { show_id: string; shows: { starts_on: string; ends_on: string | null; status: string } | null }[])
    .filter((g) => g.shows && g.shows.status === 'listed' && (g.shows.ends_on ?? g.shows.starts_on) >= t).map((g) => g.show_id);
  const { data: atShows } = showIds.length
    ? await s.from('wants').select('id,artist,item,max_cents,show_name').in('show_id', showIds.slice(0, 100)).eq('status', 'open').neq('owner_id', user.id).order('created_at', { ascending: false }).limit(20)
    : { data: [] };

  const dashboard = <>
    {!!atShows?.length && <section className="panel" id="at-your-shows">
      <h2>Wanted at your shows · {atShows.length}</h2>
      <p className="dim" style={{ margin: 0 }}>Fans want these from shows you’re going to. Offer to grab one.</p>
      <div className="list">{(atShows as any[]).map((w) => (
        <Link key={w.id} className="li" href={`/wants/${w.id}`}><div style={{ minWidth: 0 }}><div className="t">{w.artist} — {w.item}</div><div className="s">{w.show_name}{w.max_cents ? ` · up to ${usd(w.max_cents)}` : ' · open bounty'}</div></div><span className="mono faint">Offer →</span></Link>))}</div>
    </section>}
    <section className="panel" id="listings">
      <div className="row" style={{ justifyContent: 'space-between' }}><h2>Your listings</h2><span className="mono faint" style={{ fontSize: 11 }}>Only you see this</span></div>
      {!myWants?.length && !myDrops?.length && !listed?.length ? <p className="dim" style={{ margin: 0 }}>Nothing posted yet. <Link href="/wants/new" style={{ color: 'var(--ember)' }}>Post a want</Link> or <Link href="/drops/new" style={{ color: 'var(--ember)' }}>a hero drop</Link>.</p> : <>
        {!!myWants?.length && <div className="list">{(myWants as any[]).map((w) => (
          <div key={w.id} className="li"><Link href={`/wants/${w.id}`} style={{ minWidth: 0, textDecoration: 'none' }}><div className="t">Want · {w.artist} — {w.item}</div><div className="s">{w.max_cents ? `up to ${usd(w.max_cents)}` : 'open bounty'}{w.show_date ? ` · ${w.show_date}` : ''}</div></Link>
            <div className="row"><span className={`st ${w.status}`}>{w.status === 'claimed' ? 'Hero locked' : 'Open'}</span>{w.status === 'open' && <form action={setWantStatus.bind(null, w.id, 'cancelled', '/me#listings')}><SubmitButton className="btn ghost sm" pendingText="…">Close</SubmitButton></form>}</div></div>))}</div>}
        {!!myDrops?.length && <div className="list">{(myDrops as any[]).map((d) => (
          <div key={d.id} className="li"><Link href={`/drops/${d.id}`} style={{ minWidth: 0, textDecoration: 'none' }}><div className="t">Drop · {d.artist} — {d.item}</div><div className="s">{usd(d.price_cents)} · qty {d.qty}</div></Link>
            <div className="row"><span className={`st ${d.status}`}>{d.status === 'available' ? 'Live' : 'Closed'}</span><form action={setDropStatus.bind(null, d.id, d.status === 'available' ? 'closed' : 'available', '/me#listings')}><SubmitButton className="btn ghost sm" pendingText="…">{d.status === 'available' ? 'Close' : 'Reopen'}</SubmitButton></form></div></div>))}</div>}
        {!!listed?.length && <div className="list">{(listed as any[]).map((e) => (
          <Link key={e.id} className="li" href={`/shows/${e.id}`}><div style={{ minWidth: 0 }}><div className="t">Show · {e.name}</div><div className="s">{e.city} · {dateRange(e)} · {e.going_count} going</div></div><span className={`st ${e.status === 'cancelled' ? 'cancelled' : 'accepted'}`}>{e.status === 'cancelled' ? 'Cancelled' : 'Listed'}</span></Link>))}</div>}
      </>}
    </section>
  </>;

  return <ProfileView p={p} user={user} sp={sp} owner={<MeTabs on="profile" admin={adminUser} />} dashboard={dashboard} />;
}
