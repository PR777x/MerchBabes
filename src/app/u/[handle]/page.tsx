import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db, currentUser } from '@/lib/supabase/server';
import { usd, fmtDate, ago } from '@/lib/format';
import { loadProfile, accentColor } from '@/lib/profile';
import { badgesFor } from '@/lib/badges';
import { dateRange, todayISO } from '@/lib/shows';
import { Banner, RepMeter, Stamp } from '@/components/ui';
import { ReportForm } from '@/components/ReportForm';
import { ArtistChip, ProfileBanner, RingAvatar } from '@/components/ProfileBits';
import { ReviewList, type Review } from '@/components/Reviews';
import { people } from '@/lib/people';

type Props = { params: Promise<{ handle: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
type Going = { can_grab: boolean; shows: { id: string; name: string; starts_on: string; ends_on: string | null; venue: string; city: string; status: string } | null };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const p = await loadProfile(await db(), 'handle', handle.toLowerCase());
  if (!p) return { title: 'Not found · MerchBabes' };
  const name = p.display_name || `@${p.handle}`;
  return { title: `${name} (@${p.handle}) · MerchBabes`, description: p.bio || `${name}’s wants, drops, shows and reputation on MerchBabes.` };
}

export default async function ProfilePage({ params, searchParams }: Props) {
  const [{ handle }, sp, user] = await Promise.all([params, searchParams, currentUser()]);
  const s = await db();
  const p = await loadProfile(s, 'handle', handle.toLowerCase());
  if (!p) notFound();
  const [{ data: r }, { data: wants }, { data: drops }, { count: fulfilled }, follows, going, { data: revs }] = await Promise.all([
    s.from('reputation').select('hero_points,fan_points').eq('id', p.id).maybeSingle(),
    s.from('wants').select('id,artist,item,max_cents,show_name,city,show_date,status,created_at').eq('owner_id', p.id).in('status', ['open', 'claimed']).order('created_at', { ascending: false }).limit(12),
    s.from('drops').select('id,artist,item,price_cents,qty,availability,show_name,city,show_date,created_at').eq('hero_id', p.id).eq('status', 'available').order('created_at', { ascending: false }).limit(12),
    s.from('wants').select('id', { count: 'exact', head: true }).eq('owner_id', p.id).eq('status', 'fulfilled'),
    s.from('follows').select('artist').eq('user_id', p.id).order('artist').limit(100),
    user ? s.from('show_going').select('can_grab,shows(id,name,starts_on,ends_on,venue,city,status)').eq('user_id', p.id) : Promise.resolve({ data: null, error: null }),
    s.from('reviews').select('id,reviewer_id,subject_id,rating,body,created_at').eq('subject_id', p.id).order('created_at', { ascending: false }).limit(50),
  ]);
  const reviews = (revs ?? []) as Review[];
  const rp = await people(reviews.filter((x) => x.body).slice(0, 8).map((x) => x.reviewer_id));
  const name = p.display_name || `@${p.handle}`;
  const me = user?.id === p.id;
  const hero = r?.hero_points ?? 0, fan = r?.fan_points ?? 0;
  const bands = (follows.data ?? []) as { artist: string }[];
  const allGoing = ((going.data ?? []) as unknown as Going[]).filter((g) => g.shows && g.shows.status !== 'removed');
  const t = todayISO();
  const upcoming = allGoing.filter((g) => (g.shows!.ends_on ?? g.shows!.starts_on) >= t).sort((a, b) => a.shows!.starts_on.localeCompare(b.shows!.starts_on));
  const badges = badgesFor({ created_at: p.created_at, hero, fan, fulfilled: fulfilled ?? 0, shows: allGoing.length, follows: bands.length });
  const acc = accentColor(p.accent);

  return (
    <div className="wrap page" style={{ maxWidth: 960 }}>
      <Banner sp={sp} />
      <section className="passhead" style={{ ['--acc' as string]: acc }}>
        <ProfileBanner p={p} tall />
        <div className="passhead-row">
          <RingAvatar p={p} size={112} />
          <div style={{ minWidth: 0, display: 'grid', gap: 6 }}>
            <h1 className="pname" style={{ fontSize: 'clamp(38px,7vw,72px)', overflowWrap: 'anywhere' }}>{name}</h1>
            <div className="row dim" style={{ gap: 8 }}>
              <span className="mono">@{p.handle}</span>
              {p.home_metro && <span>· {p.home_metro}</span>}
              {p.instagram && <a href={`https://instagram.com/${encodeURIComponent(p.instagram)}`} target="_blank" rel="noopener noreferrer nofollow" style={{ color: 'var(--acc)' }}>· Instagram @{p.instagram}</a>}
            </div>
            {p.bio && <p style={{ margin: 0, maxWidth: '60ch' }}>{p.bio}</p>}
          </div>
        </div>
        {!!badges.length && <ul className="badges" aria-label="Badges">{badges.map((b) => <li key={b.key} className={`bdg ${b.key}`} title={b.why}>{b.label}</li>)}</ul>}
        <div className="row">
          <span className="mono faint">Member since {new Date(p.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}{fulfilled ? ` · ${fulfilled} want${fulfilled === 1 ? '' : 's'} fulfilled` : ''}</span>
          {me && <Link className="btn ghost sm" href="/me#look" style={{ marginLeft: 'auto' }}>Edit profile</Link>}
        </div>
      </section>

      <RepMeter hero={hero} fan={fan} />
      <ReviewList reviews={reviews} names={rp.names} handles={rp.handles} />

      {p.about && <section className="panel"><h2>About</h2><p style={{ margin: 0, whiteSpace: 'pre-wrap', maxWidth: '68ch' }}>{p.about}</p></section>}

      {!!bands.length && <section style={{ display: 'grid', gap: 10 }}><h2>Bands · {bands.length}</h2><div className="chips">{bands.map((b) => <ArtistChip key={b.artist} artist={b.artist} />)}</div></section>}

      {user && !going.error && <section style={{ display: 'grid', gap: 10 }}>
        <h2>Upcoming shows · {upcoming.length}</h2>
        {upcoming.length ? <div className="list">{upcoming.map((g) => (
          <Link key={g.shows!.id} className="li" href={`/shows/${g.shows!.id}`}>
            <div style={{ minWidth: 0 }}><div className="t">{g.shows!.name}</div><div className="s">{g.shows!.venue} · {g.shows!.city} · {dateRange(g.shows!)}</div></div>
            {g.can_grab ? <span className="st planned">Can grab merch</span> : <span className="st accepted">Going</span>}
          </Link>))}</div>
          : <p className="dim" style={{ margin: 0 }}>No upcoming shows marked.</p>}
      </section>}

      <h2>Open wants · {wants?.length ?? 0}</h2>
      {wants?.length ? <div className="list">{wants.map((w: any) => (
        <Link key={w.id} className="li" href={`/wants/${w.id}`}><div><div className="t">{w.artist}</div><div className="s">{w.item} · {w.max_cents ? usd(w.max_cents) : 'Open bounty'}{w.city ? ` · ${w.city}` : ''}{w.show_date ? ` · ${fmtDate(w.show_date)}` : ''} · {ago(w.created_at)}</div></div><Stamp s={w.status} /></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>No open wants.</p>}

      <h2>Hero drops · {drops?.length ?? 0}</h2>
      {drops?.length ? <div className="list">{drops.map((d: any) => (
        <Link key={d.id} className="li" href={`/drops/${d.id}`}><div><div className="t">{d.artist}</div><div className="s">{d.item} · {usd(d.price_cents)} · qty {d.qty}{d.city ? ` · ${d.city}` : ''} · {ago(d.created_at)}</div></div><Stamp s={d.availability} /></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>No drops available.</p>}

      {user && !me && <ReportForm kind="user" id={p.id} returnTo={`/u/${p.handle}`} />}
    </div>
  );
}
