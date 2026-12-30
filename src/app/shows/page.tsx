import type { Metadata } from 'next';
import Link from 'next/link';
import { currentUser, db } from '@/lib/supabase/server';
import { setGoing } from '@/app/actions/shows';
import { KINDS, SHOW_COLS, dateRange, todayISO, isPast, type Show } from '@/lib/shows';
import { Banner } from '@/components/ui';
import { ShowsTabs } from '@/components/ShowsTabs';
import { CITIES, geo, miles } from '@/lib/cities';
import { allOf } from '@/lib/board';
import { HOME_CITY, HOME_STATES, noJazz } from '@/lib/region';
import { hotShows, type HotShow } from '@/lib/hot';
import { DateStub } from '@/components/DateStub';
import { SubmitButton } from '@/components/SubmitButton';

export const metadata: Metadata = { title: 'Shows & cons · MerchBabes', description: 'Concerts, festivals, cons and signings fans are heading to. See who’s going and every want and drop for each show.' };
type SP = Promise<Record<string, string | string[] | undefined>>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const PAGE = 30, MOST = 120, HOT = 6; // a page holds up to MOST, then it turns

export default async function Shows({ searchParams }: { searchParams: SP }) {
  const [sp, user] = await Promise.all([searchParams, currentUser()]);
  const when = ['up', 'past', 'all'].includes(str(sp.when)) ? str(sp.when) : 'up';
  const kind = str(sp.kind) in KINDS ? str(sp.kind) : 'all';
  const q = str(sp.q).trim().slice(0, 60);
  const n = Math.min(MOST, Math.max(PAGE, parseInt(str(sp.n), 10) || PAGE));
  const near = ['25', '50', '100', '250'].includes(str(sp.near)) ? parseInt(str(sp.near), 10) : 0;
  // The list sticks to the home states and leaves jazz rooms out. A search or a distance says where to look, so those cover everything.
  const wide = !!q || near > 0;
  const from = Math.min(20000, Math.max(0, parseInt(str(sp.from), 10) || 0));
  const allUS = str(sp.where) === 'us', jazz = str(sp.jazz) === '1';
  const t = todayISO();
  const s = await db();
  const { data: me } = user ? await s.from('profiles').select('home_metro').eq('id', user.id).maybeSingle() : { data: null };
  const home = geo((me as { home_metro?: string } | null)?.home_metro);

  // Filters run in the database so search and distance cover every imported date, not just the first page.
  const cq = q.replace(/[,()*%_\\"]/g, ' ').replace(/\s+/g, ' ').trim();
  const nearCities = near && home ? CITIES.filter((c) => miles(home, c) <= near).map((c) => c.n) : null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const filtered = (cols: string, opts?: { count: 'exact'; head: true }): any => {
    let qb: any = s.from('shows').select(cols, opts).neq('status', 'removed');
    if (when === 'past') qb = qb.lt('starts_on', t);
    const groups = [
      when === 'up' ? `starts_on.gte.${t},ends_on.gte.${t}` : when === 'past' ? `ends_on.is.null,ends_on.lt.${t}` : null,
      cq ? `name.ilike.*${cq}*,venue.ilike.*${cq}*,city.ilike.*${cq}*,lineup_key.like.*${cq.toLowerCase()}*` : null,
      wide || allUS ? null : HOME_CITY,
    ];
    if (groups.some(Boolean)) qb = qb.or(allOf(...groups));
    if (nearCities) qb = qb.in('city', nearCities.length ? nearCities : ['-']);
    return wide || jazz ? qb : noJazz(qb);
  };
  // Upcoming opens with the shows fans here are into; the rest follow by date.
  // One count per type, done by the database: it hands back 1,000 rows at most, so counting rows here stopped at 1,000.
  const [hot, ...kindCounts] = await Promise.all([
    when === 'up' && kind === 'all' && !wide ? hotShows(s, HOT, allUS) : Promise.resolve([] as HotShow[]),
    ...Object.keys(KINDS).map((k) => filtered('id', { count: 'exact', head: true }).eq('kind', k)),
  ]);
  let listQ = filtered(SHOW_COLS);
  if (hot.length) listQ = listQ.not('id', 'in', `(${hot.map((e) => e.id).join(',')})`);
  if (kind !== 'all') listQ = listQ.eq('kind', kind);
  listQ = listQ.order('starts_on', { ascending: when === 'up' }).order('going_count', { ascending: false });
  const { data, error } = await listQ.order('id').range(from, from + n);
  const list = (data ?? []) as Show[];
  const counts: Record<string, number> = {};
  Object.keys(KINDS).forEach((k, i) => { counts[k] = kindCounts[i].count ?? 0; });
  const counted = kindCounts.every((c) => typeof c.count === 'number'); // never show a number we don't have
  const total = Object.values(counts).reduce((x, y) => x + y, 0);
  const page = list.slice(0, n);
  const top = from ? [] : hot; // later pages carry on with the list
  const ids = [...top, ...page].map((e) => e.id);

  const [{ data: ws }, { data: ds }, { data: mine }] = ids.length ? await Promise.all([
    s.from('wants').select('show_id').in('show_id', ids).eq('status', 'open'),
    s.from('drops').select('show_id').in('show_id', ids).eq('status', 'available'),
    user ? s.from('show_going').select('show_id,can_grab').eq('user_id', user.id).in('show_id', ids) : Promise.resolve({ data: [] }),
  ]) : [{ data: [] }, { data: [] }, { data: [] }];
  const tally = (rows: { show_id: string }[] | null) => (rows ?? []).reduce<Record<string, number>>((m, r) => ((m[r.show_id] = (m[r.show_id] ?? 0) + 1), m), {});
  const wantN = tally(ws as { show_id: string }[]), dropN = tally(ds as { show_id: string }[]);
  const going = new Map(((mine ?? []) as { show_id: string; can_grab: boolean }[]).map((g) => [g.show_id, g.can_grab]));

  const href = (over: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    for (const [key, v] of Object.entries({ when: when === 'up' ? null : when, kind: kind === 'all' ? null : kind, q: q || null, near: near || null, where: allUS ? 'us' : null, jazz: jazz ? '1' : null, from: null, ...over })) if (v !== null && v !== '') p.set(key, String(v));
    const qs = p.toString();
    return qs ? `/shows?${qs}` : '/shows';
  };
  const here = href({});

  const card = (e: Show & { followed?: string | null }) => {
    const g = going.get(e.id), past = isPast(e), followed = e.followed;
    return (
      <article key={e.id} className={`ecard${e.status === 'cancelled' ? ' off' : ''}`}>
        <DateStub date={e.starts_on} end={e.ends_on} />
        <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
          <div className="row" style={{ gap: 6 }}><span className={`st k-${e.kind}`}>{KINDS[e.kind] ?? 'Other'}</span>{e.status === 'cancelled' && <span className="st cancelled">Cancelled</span>}{e.status_note && e.status !== 'cancelled' && <span className="st claimed">{e.status_note}</span>}{past && <span className="st closed">Past</span>}</div>
          <Link className="nm" href={`/shows/${e.id}`}>{e.name}</Link>
          <div className="ln">{e.venue} · {e.city} · {dateRange(e)}{e.lineup.length ? <><br />{e.lineup.join(', ')}</> : null}</div>
          {followed ? <div className="counts"><span>Fans here follow <b>{followed}</b></span></div>
            : <div className="counts"><span><b>{e.going_count}</b> going</span><span><b>{wantN[e.id] ?? 0}</b> wants</span><span><b>{dropN[e.id] ?? 0}</b> drops</span></div>}
          {user && e.status === 'listed' && !past && <form action={setGoing.bind(null, e.id, g === undefined ? 'going' : 'off', here)}>
            <SubmitButton className={`going${g !== undefined ? ' on' : ''}`} pendingText="…">{g !== undefined ? (g ? '✓ Going · can grab' : '✓ Going') : 'I’m going'}</SubmitButton>
          </form>}
        </div>
      </article>);
  };

  return (
    <>
      <section className="stage"><div className="wrap page" style={{ paddingBottom: 0, gap: 12 }}>
        <span className="mono" style={{ color: 'var(--ember)' }}>The circuit</span>
        <h1 className="hero-h1">Shows &amp; cons</h1>
        <p className="dim" style={{ margin: 0, maxWidth: '60ch' }}>Concerts, festivals, cons and signings people here are heading to. Mark yourself going, see the merch booth, and find every want and drop for that show.</p>
        <Banner sp={sp} />
      </div></section>
      <div className="wrap page">
        <ShowsTabs on="shows" />
        <form className="searchbar" role="search" action="/shows">
          {when !== 'up' && <input type="hidden" name="when" value={when} />}
          {near > 0 && <input type="hidden" name="near" value={near} />}
          {allUS && <input type="hidden" name="where" value="us" />}
          {jazz && <input type="hidden" name="jazz" value="1" />}
          {kind !== 'all' && <input type="hidden" name="kind" value={kind} />}
          <label className="sr-only" htmlFor="sq">Search show, lineup, venue or city</label>
          <input className="inp" id="sq" name="q" type="search" defaultValue={q} placeholder="Sleep Token, Fillmore, Baltimore" />
          <button className="btn ghost" type="submit">Search</button>
          <Link className="btn" href="/shows/new">+ Add a show</Link>
        </form>
        <div className="row" role="group" aria-label="When">
          {([['up', 'Upcoming'], ['past', 'Past'], ['all', 'All dates']] as const).map(([v, l]) => <Link key={v} className={`chip${when === v ? ' on' : ''}`} aria-current={when === v ? 'true' : undefined} href={href({ when: v === 'up' ? null : v, n: null })}>{l}</Link>)}
        </div>
        {user && <div className="row" role="group" aria-label="Distance">
          <span className="mono faint" style={{ fontSize: 11 }}>Near {home ? home.n : 'you'}:</span>
          {home ? ([0, 25, 50, 100, 250] as const).map((d) => <Link key={d} className={`chip${near === d ? ' on' : ''}`} href={href({ near: d || null, n: null })}>{d ? `${d} mi` : 'Off'}</Link>)
            : <Link className="mono" href="/me/edit#about" style={{ color: 'var(--ember)', fontSize: 13 }}>Set your home metro to filter by distance →</Link>}
        </div>}
        {wide ? <p className="faint" style={{ margin: 0, fontSize: 13 }}>{near ? 'Every state in range, jazz rooms included.' : 'Search looks in every state, jazz rooms included.'}</p>
          : <div className="row" role="group" aria-label="Where">
            <Link className={`chip${allUS ? '' : ' on'}`} aria-current={allUS ? undefined : 'true'} href={href({ where: null, n: null })}>{HOME_STATES.join(' ')}</Link>
            <Link className={`chip${allUS ? ' on' : ''}`} aria-current={allUS ? 'true' : undefined} href={href({ where: 'us', n: null })}>All US</Link>
            <Link className={`chip${jazz ? ' on' : ''}`} aria-current={jazz ? 'true' : undefined} href={href({ jazz: jazz ? null : '1', n: null })}>{jazz ? 'Jazz rooms ×' : '+ Jazz rooms'}</Link>
          </div>}
        <div className="row" role="group" aria-label="Type">
          <Link className={`chip${kind === 'all' ? ' on' : ''}`} href={href({ kind: null, n: null })}>All{counted && <b>{total}</b>}</Link>
          {Object.entries(KINDS).filter(([key]) => !counted || counts[key] || kind === key).map(([key, l]) => <Link key={key} className={`chip${kind === key ? ' on' : ''}`} href={href({ kind: key, n: null })}>{l}{counted && <b>{counts[key]}</b>}</Link>)}
        </div>

        {error ? <div className="empty"><h2>Shows are almost here</h2><p className="dim" style={{ margin: 0 }}>This section turns on after the latest database update.</p></div>
          : page.length || top.length ? <>
            {top.length > 0 && <section style={{ display: 'grid', gap: 12 }} aria-labelledby="hot">
              <h2 id="hot" style={{ fontSize: 28 }}>What fans here are into</h2>
              <p className="faint" style={{ margin: 0, fontSize: 13 }}>Shows with wants, drops or people going come first, then the next date for bands fans follow.</p>
              <div className="egrid">{top.map(card)}</div>
            </section>}
            {top.length > 0 && page.length > 0 && <h2 style={{ fontSize: 28 }}>Everything else, by date</h2>}
            {page.length > 0 && <div className="egrid">{page.map(card)}</div>}
          </>
          : <div className="empty">
               <h2>{!total && !wide && !allUS ? 'Nothing in the home states' : total || wide ? 'Nothing matches' : when === 'past' ? 'No past shows yet' : 'No shows listed yet'}</h2>
              <p className="dim" style={{ margin: 0 }}>{!total && !wide && !allUS ? `No ${when === 'past' ? 'past ' : ''}shows in PA, NJ, NY, DE, MD or DC.` : total || wide ? 'Try another type or date range, or clear the search.' : 'Add a show you’re going to. Wants and drops can then be tied to it, and everyone heading there can find each other.'}</p>
              {!total && !wide && !allUS ? <Link className="btn ghost" href={href({ where: 'us', n: null })}>Look in all US</Link> : total || wide ? <Link className="btn ghost" href="/shows">Clear filters</Link> : <Link className="btn" href="/shows/new">Add the first show</Link>}
            </div>}
        {(list.length > n || from > 0) && <div className="row" style={{ justifyContent: 'center' }}>
          {from > 0 && <Link className="btn ghost" href={href({ n: MOST, from: Math.max(0, from - MOST) || null })}>← Earlier in the list</Link>}
          {list.length > n && (n < MOST ? <Link className="btn ghost" href={href({ n: n + PAGE, from: from || null })} scroll={false}>Load more</Link>
            : <Link className="btn ghost" href={href({ n: MOST, from: from + n })}>Next {MOST} shows →</Link>)}
        </div>}
      </div>
    </>
  );
}
