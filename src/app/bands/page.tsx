import type { Metadata } from 'next';
import Link from 'next/link';
import { db } from '@/lib/supabase/server';
import { ARTIST_COLS, type Artist } from '@/lib/artists';
import { bandHref } from '@/lib/slug';
import { initials } from '@/components/ui';
import { ShowsTabs } from '@/components/ShowsTabs';

export const metadata: Metadata = { title: 'Bands · MerchBabes', description: 'Bands on tour, their upcoming dates, and the merch fans want and heroes are grabbing.' };
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const PAGE = 48;

export default async function Bands({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = str(sp.q).replace(/[%_,()*\\"]/g, ' ').trim().slice(0, 60);
  const genre = str(sp.genre).slice(0, 40);
  const n = Math.min(240, Math.max(PAGE, parseInt(str(sp.n), 10) || PAGE));
  const s = await db();
  let qb = s.from('artists').select(ARTIST_COLS).or('upcoming_count.gt.0,followers.gt.0');
  if (q) qb = qb.ilike('name', `%${q}%`);
  if (genre) qb = qb.eq('genre', genre);
  const [{ data, error }, { data: g }] = await Promise.all([
    qb.order('upcoming_count', { ascending: false }).order('followers', { ascending: false }).order('name').limit(n + 1),
    s.from('artists').select('genre').gt('upcoming_count', 0).neq('genre', '').limit(3000),
  ]);
  const list = (data ?? []) as Artist[];
  const genres = Object.entries(((g ?? []) as { genre: string }[]).reduce<Record<string, number>>((m, r) => ((m[r.genre] = (m[r.genre] ?? 0) + 1), m), {}))
    .sort((x, y) => y[1] - x[1]).slice(0, 10).map(([k]) => k);
  const href = (over: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: q || null, genre: genre || null, ...over })) if (v !== null && v !== '') p.set(k, String(v));
    return p.toString() ? `/bands?${p}` : '/bands';
  };

  return (
    <>
      <section className="stage"><div className="wrap page" style={{ paddingBottom: 0, gap: 12 }}>
        <span className="mono" style={{ color: 'var(--ember)' }}>The circuit</span>
        <h1 className="hero-h1">Bands</h1>
        <p className="dim" style={{ margin: 0, maxWidth: '60ch' }}>Who’s touring, where, and what merch fans are hunting. Tour dates update automatically every morning. Band photos come from Wikimedia Commons; open a band for the photo credit.</p>
      </div></section>
      <div className="wrap page">
        <ShowsTabs on="bands" />
        <form className="searchbar" role="search" action="/bands">
          {genre && <input type="hidden" name="genre" value={genre} />}
          <label className="sr-only" htmlFor="bq">Search bands</label>
          <input className="inp" id="bq" name="q" type="search" defaultValue={q} placeholder="Search a band" />
          <button className="btn ghost" type="submit">Search</button>
        </form>
        {!!genres.length && <div className="row" role="group" aria-label="Genre">
          <Link className={`chip${!genre ? ' on' : ''}`} href={href({ genre: null, n: null })}>All</Link>
          {genres.map((x) => <Link key={x} className={`chip${genre === x ? ' on' : ''}`} href={href({ genre: x, n: null })}>{x}</Link>)}
        </div>}
        {error ? <div className="empty"><h2>Band profiles are almost here</h2><p className="dim" style={{ margin: 0 }}>This section turns on after the latest database update.</p></div>
          : list.length ? <div className="bandgrid">{list.slice(0, n).map((a) => (
            <Link key={a.key} className="bandcard" href={bandHref(a.name)}>
              <div className="ph">{a.image_url ? <img src={a.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="ini">{initials(a.name)}</span>}</div>
              <div className="bd"><div className="art">{a.name}</div>
                <div className="counts"><span><b>{a.upcoming_count}</b> dates</span>{!!a.followers && <span><b>{a.followers}</b> following</span>}{a.genre && <span>{a.genre}</span>}</div></div>
            </Link>))}</div>
          : <div className="empty"><h2>{q || genre ? 'No bands match' : 'No bands yet'}</h2><p className="dim" style={{ margin: 0 }}>{q || genre ? 'Try another search.' : 'Bands appear here once tour dates are imported or someone follows them.'}</p>{(q || genre) && <Link className="btn ghost" href="/bands">Clear</Link>}</div>}
        {list.length > n && <div className="row" style={{ justifyContent: 'center' }}><Link className="btn ghost" href={href({ n: n + PAGE })} scroll={false}>Load more</Link></div>}
      </div>
    </>
  );
}
