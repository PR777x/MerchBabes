import Link from 'next/link';
import { db, currentUser } from '@/lib/supabase/server';
import { Banner } from '@/components/ui';
import { FollowPerson } from '@/components/FollowPerson';
import { TrustLine } from '@/components/Trust';
import { trustFor } from '@/lib/trust';

export const metadata = { title: 'People · MerchBabes', description: 'Find heroes and fans on MerchBabes, and follow the ones you like dealing with.' };

type P = { id: string; handle: string; display_name: string; avatar_url: string | null; home_metro: string };
const COLS = 'id,handle,display_name,avatar_url,home_metro';
const esc = (s: string) => s.replace(/[\\%_,()]/g, (c) => `\\${c}`);

/** People: search by name or @handle, plus the people you follow, who follow you, and who you've done deals with. */
export default async function People({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [sp, user] = await Promise.all([searchParams, currentUser()]);
  const q = typeof sp.q === 'string' ? sp.q.trim().replace(/^@/, '').slice(0, 40) : '';
  const s = await db();
  const here = q ? `/people?q=${encodeURIComponent(q)}` : '/people';

  // Hidden profiles (SQL 0018) stay out of search; before that column exists, search as before.
  const search = (hide: boolean) => {
    let qb = s.from('profiles').select(COLS).eq('banned', false);
    if (hide) qb = qb.eq('hidden', false);
    return qb.or(`handle.ilike.%${esc(q.toLowerCase())}%,display_name.ilike.%${esc(q)}%`).order('handle').limit(30);
  };
  const { data: hits } = q.length >= 2
    ? await search(true).then((r) => (r.error ? search(false) : r))
    : { data: [] };

  let following: P[] = [], followers: P[] = [], partners: (P & { deals: number })[] = [];
  let iFollow = new Set<string>(), followsMe = new Set<string>();
  if (user) {
    const [{ data: f1 }, { data: f2 }, { data: dp }] = await Promise.all([
      s.from('user_follows').select('followee').eq('follower', user.id).order('created_at', { ascending: false }).limit(500),
      s.from('user_follows').select('follower').eq('followee', user.id).order('created_at', { ascending: false }).limit(500),
      s.rpc('deal_partners', { p_limit: 40 }),
    ]);
    iFollow = new Set((f1 ?? []).map((r: { followee: string }) => r.followee));
    followsMe = new Set((f2 ?? []).map((r: { follower: string }) => r.follower));
    const dealt = ((dp ?? []) as { id: string; deals: number }[]);
    const ids = [...new Set([...iFollow, ...followsMe, ...dealt.map((d) => d.id)])].slice(0, 600);
    const { data: ps } = ids.length ? await s.from('profiles').select(COLS).in('id', ids) : { data: [] };
    const byId = new Map(((ps ?? []) as P[]).map((p) => [p.id, p]));
    following = [...iFollow].map((id) => byId.get(id)).filter((p): p is P => !!p);
    followers = [...followsMe].map((id) => byId.get(id)).filter((p): p is P => !!p);
    partners = dealt.map((d) => byId.get(d.id) && { ...byId.get(d.id)!, deals: d.deals }).filter((p): p is P & { deals: number } => !!p);
  }
  const results = ((hits ?? []) as P[]).filter((p) => p.id !== user?.id);
  const trust = await trustFor([...results, ...following, ...partners].map((p) => p.id).slice(0, 100));

  const row = (p: P, note?: string) => (
    <div key={p.id} className="li person">
      <Link href={`/u/${p.handle}`} className="person-main">
        <span className="person-av">{p.avatar_url ? <img src={p.avatar_url} alt="" loading="lazy" /> : (p.display_name || p.handle).slice(0, 1).toUpperCase()}</span>
        <span style={{ minWidth: 0, display: 'grid', gap: 2 }}>
          <b>{p.display_name || `@${p.handle}`}</b>
          <span className="faint" style={{ fontSize: 13 }}>@{p.handle}{p.home_metro ? ` · ${p.home_metro}` : ''}{note ? ` · ${note}` : ''}{followsMe.has(p.id) ? ' · follows you' : ''}</span>
          <TrustLine t={trust[p.id]} />
        </span>
      </Link>
      {user?.id !== p.id && <FollowPerson id={p.id} following={iFollow.has(p.id)} followsYou={followsMe.has(p.id)} returnTo={here} signedIn={!!user} />}
    </div>
  );

  return (
    <div className="wrap page" style={{ maxWidth: 760 }}>
      <div><span className="mono" style={{ color: 'var(--ember)' }}>The crew</span><h1 style={{ fontSize: 'clamp(40px, 8vw, 64px)' }}>People</h1>
        <p className="dim" style={{ margin: 0 }}>Find heroes and fans, and follow the ones you like dealing with. You’ll get an alert when someone you follow posts a drop or a want.</p></div>
      <Banner sp={sp} />
      <form className="row" action="/people" role="search" style={{ flexWrap: 'nowrap' }}>
        <label className="sr-only" htmlFor="pq">Search people</label>
        <input className="inp" id="pq" name="q" defaultValue={q} placeholder="Name or @handle" autoComplete="off" />
        <button className="btn ghost" type="submit">Search</button>
      </form>

      {q && <section style={{ display: 'grid', gap: 10 }}>
        <h2>{q.length < 2 ? 'Type at least 2 letters' : `Results · ${results.length}`}</h2>
        {q.length >= 2 && (results.length ? <div className="list">{results.map((p) => row(p))}</div> : <p className="dim" style={{ margin: 0 }}>Nobody matches “{q}”.</p>)}
      </section>}

      {!user ? <p className="dim" style={{ margin: 0 }}><Link href="/login?next=/people" style={{ color: 'var(--ember)' }}>Sign in</Link> to follow people and see who you’ve dealt with.</p> : <>
        <section style={{ display: 'grid', gap: 10 }} id="dealt">
          <h2>People you’ve dealt with · {partners.length}</h2>
          {partners.length ? <div className="list">{partners.map((p) => row(p, `${p.deals} deal${p.deals === 1 ? '' : 's'} together`))}</div>
            : <p className="dim" style={{ margin: 0 }}>Nobody yet. After a deal, the hero or fan shows up here so you can follow them.</p>}
        </section>
        <section style={{ display: 'grid', gap: 10 }} id="following">
          <h2>Following · {following.length}</h2>
          {following.length ? <div className="list">{following.map((p) => row(p))}</div> : <p className="dim" style={{ margin: 0 }}>You’re not following anyone yet.</p>}
        </section>
        <section style={{ display: 'grid', gap: 10 }} id="followers">
          <h2>Followers · {followers.length}</h2>
          {followers.length ? <div className="list">{followers.map((p) => row(p))}</div> : <p className="dim" style={{ margin: 0 }}>No followers yet.</p>}
        </section>
      </>}
    </div>
  );
}
