import Link from 'next/link';
import { db } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { usd, fmtDate, ago } from '@/lib/format';
import { accentColor, type FullProfile } from '@/lib/profile';
import { badgesFor } from '@/lib/badges';
import { dateRange, todayISO } from '@/lib/shows';
import { Banner, RepMeter, Stamp } from '@/components/ui';
import { ReportForm } from '@/components/ReportForm';
import { ArtistChip, ProfileBanner, RingAvatar } from '@/components/ProfileBits';
import { ReviewList, type Review } from '@/components/Reviews';
import { people } from '@/lib/people';
import { trustFor } from '@/lib/trust';
import { TrustLine } from '@/components/Trust';
import { ShareButton } from '@/components/ShareButton';
import { SubmitButton } from '@/components/SubmitButton';
import { blockUser, unblockUser } from '@/app/actions/deals';
import { FollowPerson } from '@/components/FollowPerson';
import { env } from '@/lib/env';

type Going = { can_grab: boolean; shows: { id: string; name: string; starts_on: string; ends_on: string | null; venue: string; city: string; status: string } | null };

/**
 * A person's profile as everyone sees it. My Pass renders the same view for the owner,
 * with their edit/settings bar (`owner`) and private dashboard (`dashboard`) slotted in.
 */
export async function ProfileView({ p, user, sp, owner, dashboard }: {
  p: FullProfile; user: { id: string } | null; sp: Record<string, string | string[] | undefined>;
  owner?: React.ReactNode; dashboard?: React.ReactNode;
}) {
  const s = await db();
  // Shows are private (SQL 0018): only you see your upcoming shows; past shows only if you share your history.
  const me = user?.id === p.id;
  const shareHistory = me || !!p.history_public;
  const [{ data: r }, { data: wants }, { data: drops }, { count: fulfilled }, follows, going, { data: revs }] = await Promise.all([
    s.from('reputation').select('hero_points,fan_points').eq('id', p.id).maybeSingle(),
    s.from('wants').select('id,artist,item,max_cents,show_name,city,show_date,status,created_at').eq('owner_id', p.id).in('status', ['open', 'claimed']).order('created_at', { ascending: false }).limit(12),
    s.from('drops').select('id,artist,item,price_cents,qty,availability,show_name,city,show_date,created_at').eq('hero_id', p.id).eq('status', 'available').order('created_at', { ascending: false }).limit(12),
    s.from('wants').select('id', { count: 'exact', head: true }).eq('owner_id', p.id).eq('status', 'fulfilled'),
    s.from('follows').select('artist').eq('user_id', p.id).order('artist').limit(100),
    user && shareHistory ? s.from('show_going').select('can_grab,shows(id,name,starts_on,ends_on,venue,city,status)').eq('user_id', p.id) : Promise.resolve({ data: null, error: null }),
    s.from('reviews').select('id,reviewer_id,subject_id,rating,body,created_at').eq('subject_id', p.id).order('created_at', { ascending: false }).limit(50),
  ]);
  // Merch runs: completed deals where this person grabbed merch for someone. Public highlights, no buyer named.
  const svc = admin();
  const { data: done } = await svc.from('orders').select('id,title,want_id,drop_id,released_at').eq('seller_id', p.id).eq('status', 'released').order('released_at', { ascending: false }).limit(24);
  const wIds = (done ?? []).map((o: any) => o.want_id).filter(Boolean), dIds = (done ?? []).map((o: any) => o.drop_id).filter(Boolean);
  const [{ data: rw }, { data: rd }, hist] = await Promise.all([
    wIds.length ? svc.from('wants').select('id,show_name,show_date,city').in('id', wIds) : Promise.resolve({ data: [] }),
    dIds.length ? svc.from('drops').select('id,show_name,show_date,city').in('id', dIds) : Promise.resolve({ data: [] }),
    user && shareHistory ? s.from('attended').select('pitlog_show_id,date,end_date,lineup,venue,city,tour').eq('user_id', p.id).order('date', { ascending: false }).limit(1500) : Promise.resolve({ data: null, error: null }),
  ]);
  const src = new Map<string, any>([...(rw ?? []), ...(rd ?? [])].map((x: any) => [x.id, x]));
  type Run = { id: string; title: string; show: string | null; date: string; city: string | null };
  const runs: Run[] = (done ?? []).map((o: any) => { const x = src.get(o.want_id ?? o.drop_id) ?? {}; return { id: o.id as string, title: o.title as string, show: x.show_name as string | null, date: (x.show_date ?? o.released_at?.slice(0, 10)) as string, city: x.city as string | null }; });
  const runDates = new Set(runs.map((r) => r.date));
  const reviews = (revs ?? []) as Review[];
  const other = !!user && user.id !== p.id;
  const [rp, trust, { data: blockRow }, { data: counts }, { data: rel }] = await Promise.all([
    people(reviews.filter((x) => x.body).slice(0, 8).map((x) => x.reviewer_id)),
    trustFor([p.id]),
    other ? s.from('blocks').select('blocked').eq('blocker', user!.id).eq('blocked', p.id).maybeSingle() : Promise.resolve({ data: null }),
    s.rpc('follow_counts', { p_id: p.id }),
    other ? s.from('user_follows').select('follower,followee').or(`and(follower.eq.${user!.id},followee.eq.${p.id}),and(follower.eq.${p.id},followee.eq.${user!.id})`) : Promise.resolve({ data: null }),
  ]);
  const fc = ((counts ?? []) as { followers: number; following: number }[])[0];
  const iFollow = ((rel ?? []) as { follower: string }[]).some((r) => r.follower === user?.id);
  const followsMe = ((rel ?? []) as { follower: string }[]).some((r) => r.follower === p.id);
  const name = p.display_name || `@${p.handle}`;
  const hero = r?.hero_points ?? 0, fan = r?.fan_points ?? 0;
  const bands = (follows.data ?? []) as { artist: string }[];
  const allGoing = ((going.data ?? []) as unknown as Going[]).filter((g) => g.shows && g.shows.status !== 'removed');
  const t = todayISO();
  const upcoming = allGoing.filter((g) => me && (g.shows!.ends_on ?? g.shows!.starts_on) >= t).sort((a, b) => a.shows!.starts_on.localeCompare(b.shows!.starts_on));
  // Past shows: going-to shows that have happened, plus Pit Log history. Same date + venue counts once.
  type Past = { key: string; date: string; title: string; place: string; showId?: string };
  const pastMap = new Map<string, Past>();
  for (const g of allGoing.filter((g) => (g.shows!.ends_on ?? g.shows!.starts_on) < t)) {
    const sh = g.shows!; pastMap.set(`${sh.starts_on}|${sh.venue.toLowerCase()}`, { key: sh.id, date: sh.starts_on, title: sh.name, place: `${sh.venue} · ${sh.city}`, showId: sh.id });
  }
  for (const a of ((hist.data ?? []) as { pitlog_show_id: string; date: string; lineup: string[]; venue: string; city: string; tour: string }[])) {
    const k = `${a.date}|${a.venue.toLowerCase()}`;
    if (!pastMap.has(k)) pastMap.set(k, { key: a.pitlog_show_id, date: a.date, title: a.lineup.slice(0, 3).join(', ') || a.tour || 'A show', place: [a.venue, a.city].filter(Boolean).join(' · ') });
  }
  const past = [...pastMap.values()].sort((x, y) => y.date.localeCompare(x.date));
  const badges = badgesFor({ created_at: p.created_at, hero, fan, fulfilled: fulfilled ?? 0, shows: allGoing.length + (hist.data?.length ?? 0), follows: bands.length });
  const acc = accentColor(p.accent);

  return (
    <div className="wrap page" style={{ maxWidth: 960 }}>
      {owner}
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
        <TrustLine t={trust[p.id]} />
        <div className="row">
          <span className="mono faint">Member since {new Date(p.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}{fulfilled ? ` · ${fulfilled} want${fulfilled === 1 ? '' : 's'} fulfilled` : ''}</span>
          {fc && <span className="mono faint">{me ? <Link href="/people#following">{fc.followers} follower{fc.followers === 1 ? '' : 's'} · {fc.following} following</Link> : <>{fc.followers} follower{fc.followers === 1 ? '' : 's'} · {fc.following} following</>}{followsMe ? ' · follows you' : ''}</span>}
          <span className="row" style={{ marginLeft: 'auto', gap: 8 }}>
            {!me && !blockRow && <FollowPerson id={p.id} following={iFollow} followsYou={followsMe} returnTo={`/u/${p.handle}`} signedIn={!!user} />}
            {me && !owner && <Link className="btn ghost sm" href="/me/edit">Edit profile</Link>}
            <ShareButton url={`${env.siteUrl}/u/${p.handle}`} title={`${name} on MerchBabes`} />
          </span>
        </div>
      </section>

      {dashboard}
      <RepMeter hero={hero} fan={fan} />
      <ReviewList reviews={reviews} names={rp.names} handles={rp.handles} />

      {p.about && <section className="panel"><h2>About</h2><p style={{ margin: 0, whiteSpace: 'pre-wrap', maxWidth: '68ch' }}>{p.about}</p></section>}

      {!!bands.length && <section style={{ display: 'grid', gap: 10 }}><h2>Bands · {bands.length}</h2><div className="chips">{bands.map((b) => <ArtistChip key={b.artist} artist={b.artist} />)}</div></section>}

      {me && !going.error && <section style={{ display: 'grid', gap: 10 }}>
        <h2>Upcoming shows · {upcoming.length}</h2>
        <p className="faint" style={{ margin: 0, fontSize: 13 }}>Only you see these. Fans see you on a show’s page only if you offered to grab merch there.</p>
        {upcoming.length ? <div className="list">{upcoming.map((g) => (
          <Link key={g.shows!.id} className="li" href={`/shows/${g.shows!.id}`}>
            <div style={{ minWidth: 0 }}><div className="t">{g.shows!.name}</div><div className="s">{g.shows!.venue} · {g.shows!.city} · {dateRange(g.shows!)}</div></div>
            {g.can_grab ? <span className="st planned">Can grab merch</span> : <span className="st accepted">Going</span>}
          </Link>))}</div>
          : <p className="dim" style={{ margin: 0 }}>No upcoming shows marked.</p>}
      </section>}

      {!!runs.length && <section style={{ display: 'grid', gap: 10 }}>
        <h2>Merch runs · {runs.length}</h2>
        <p className="dim" style={{ margin: 0 }}>Shows where {me ? 'you' : name} grabbed merch for a fan who couldn’t make it.</p>
        <div className="runs">{runs.map((r) => (
          <div key={r.id} className="run"><span className="mono" style={{ color: 'var(--ember)', fontSize: 11 }}>{r.date ? fmtDate(r.date) : 'Completed'}</span><b>{r.title}</b><span className="dim" style={{ fontSize: 13 }}>{(shareHistory ? [r.show, r.city] : [r.show]).filter(Boolean).join(' · ') || 'Merch run'}</span></div>))}</div>
      </section>}

      {user && shareHistory && !!past.length && <details className="past">
        <summary><h2 style={{ display: 'inline' }}>Past shows · {past.length}</h2> <span className="mono faint" style={{ fontSize: 11 }}>Tap to show</span></summary>
        <div className="list" style={{ marginTop: 10 }}>{past.slice(0, 300).map((x) => {
          const body = <><div style={{ minWidth: 0 }}><div className="t">{x.title}</div><div className="s">{x.place} · {fmtDate(x.date)}</div></div>{runDates.has(x.date) && <span className="st planned">Merch run</span>}</>;
          return x.showId ? <Link key={x.key} className="li" href={`/shows/${x.showId}`}>{body}</Link> : <div key={x.key} className="li">{body}</div>;
        })}</div>
        {past.length > 300 && <p className="faint" style={{ fontSize: 13 }}>Showing the latest 300.</p>}
      </details>}

      <h2>Open wants · {wants?.length ?? 0}</h2>
      {wants?.length ? <div className="list">{wants.map((w: any) => (
        <Link key={w.id} className="li" href={`/wants/${w.id}`}><div><div className="t">{w.artist}</div><div className="s">{w.item} · {w.max_cents ? usd(w.max_cents) : 'Any price'}{w.city ? ` · ${w.city}` : ''}{w.show_date ? ` · ${fmtDate(w.show_date)}` : ''} · {ago(w.created_at)}</div></div><Stamp s={w.status} /></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>No open wants.</p>}

      <h2>Hero drops · {drops?.length ?? 0}</h2>
      {drops?.length ? <div className="list">{drops.map((d: any) => (
        <Link key={d.id} className="li" href={`/drops/${d.id}`}><div><div className="t">{d.artist}</div><div className="s">{d.item} · {usd(d.price_cents)} · qty {d.qty}{d.city ? ` · ${d.city}` : ''} · {ago(d.created_at)}</div></div><Stamp s={d.availability} /></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>No drops available.</p>}

      {user && !me && <div className="row" style={{ gap: 12, alignItems: 'start' }}>
        <ReportForm kind="user" id={p.id} returnTo={`/u/${p.handle}`} />
        {blockRow ? <form action={unblockUser.bind(null, p.id, `/u/${p.handle}`)}><SubmitButton className="btn ghost sm" pendingText="…">Unblock</SubmitButton></form>
          : <form action={blockUser.bind(null, p.id, `/u/${p.handle}`)}><SubmitButton className="btn ghost sm" pendingText="…">Block @{p.handle}</SubmitButton></form>}
      </div>}
    </div>
  );
}
