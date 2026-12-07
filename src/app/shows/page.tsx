import type { Metadata } from 'next';
import Link from 'next/link';
import { currentUser, db } from '@/lib/supabase/server';
import { setGoing } from '@/app/actions/shows';
import { KINDS, SHOW_COLS, dateRange, todayISO, isPast, type Show } from '@/lib/shows';
import { Banner } from '@/components/ui';
import { DateStub } from '@/components/DateStub';
import { SubmitButton } from '@/components/SubmitButton';

export const metadata: Metadata = { title: 'Shows & cons · MerchBabes', description: 'Concerts, festivals, cons and signings fans are heading to. See who’s going and every want and drop for each show.' };
type SP = Promise<Record<string, string | string[] | undefined>>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const PAGE = 30;

export default async function Shows({ searchParams }: { searchParams: SP }) {
  const [sp, user] = await Promise.all([searchParams, currentUser()]);
  const when = ['up', 'past', 'all'].includes(str(sp.when)) ? str(sp.when) : 'up';
  const kind = str(sp.kind) in KINDS ? str(sp.kind) : 'all';
  const q = str(sp.q).trim().slice(0, 60);
  const n = Math.min(120, Math.max(PAGE, parseInt(str(sp.n), 10) || PAGE));
  const t = todayISO();
  const s = await db();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let qb: any = s.from('shows').select(SHOW_COLS).neq('status', 'removed');
  if (when === 'up') qb = qb.or(`starts_on.gte.${t},ends_on.gte.${t}`).order('starts_on', { ascending: true });
  else if (when === 'past') qb = qb.lt('starts_on', t).or(`ends_on.is.null,ends_on.lt.${t}`).order('starts_on', { ascending: false });
  else qb = qb.order('starts_on', { ascending: false });
  const { data, error } = await qb.limit(400);
  const base = (data ?? []) as Show[];
  const k = q.toLowerCase();
  const matchQ = (e: Show) => !k || [e.name, e.lineup.join(' '), e.venue, e.city].join(' ').toLowerCase().includes(k);
  const qList = base.filter(matchQ);
  const counts: Record<string, number> = {};
  for (const e of qList) counts[e.kind] = (counts[e.kind] ?? 0) + 1;
  const list = qList.filter((e) => kind === 'all' || e.kind === kind);
  const page = list.slice(0, n);
  const ids = page.map((e) => e.id);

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
    for (const [key, v] of Object.entries({ when: when === 'up' ? null : when, kind: kind === 'all' ? null : kind, q: q || null, ...over })) if (v !== null && v !== '') p.set(key, String(v));
    const qs = p.toString();
    return qs ? `/shows?${qs}` : '/shows';
  };
  const here = href({});

  return (
    <>
      <section className="stage"><div className="wrap page" style={{ paddingBottom: 0, gap: 12 }}>
        <span className="mono" style={{ color: 'var(--ember)' }}>The circuit</span>
        <h1 className="hero-h1">Shows &amp; cons</h1>
        <p className="dim" style={{ margin: 0, maxWidth: '60ch' }}>Concerts, festivals, cons and signings people here are heading to. Mark yourself going, see the merch booth, and find every want and drop for that show.</p>
        <Banner sp={sp} />
      </div></section>
      <div className="wrap page">
        <form className="searchbar" role="search" action="/shows">
          {when !== 'up' && <input type="hidden" name="when" value={when} />}
          {kind !== 'all' && <input type="hidden" name="kind" value={kind} />}
          <label className="sr-only" htmlFor="sq">Search show, lineup, venue or city</label>
          <input className="inp" id="sq" name="q" type="search" defaultValue={q} placeholder="Sleep Token, Fillmore, Baltimore" />
          <button className="btn ghost" type="submit">Search</button>
          <Link className="btn" href="/shows/new">+ Add a show</Link>
        </form>
        <div className="row" role="group" aria-label="When">
          {([['up', 'Upcoming'], ['past', 'Past'], ['all', 'All dates']] as const).map(([v, l]) => <Link key={v} className={`chip${when === v ? ' on' : ''}`} aria-current={when === v ? 'true' : undefined} href={href({ when: v === 'up' ? null : v, n: null })}>{l}</Link>)}
        </div>
        <div className="row" role="group" aria-label="Type">
          <Link className={`chip${kind === 'all' ? ' on' : ''}`} href={href({ kind: null, n: null })}>All<b>{qList.length}</b></Link>
          {Object.entries(KINDS).filter(([key]) => counts[key] || kind === key).map(([key, l]) => <Link key={key} className={`chip${kind === key ? ' on' : ''}`} href={href({ kind: key, n: null })}>{l}<b>{counts[key] ?? 0}</b></Link>)}
        </div>

        {error ? <div className="empty"><h2>Shows are almost here</h2><p className="dim" style={{ margin: 0 }}>This section turns on after the latest database update.</p></div>
          : page.length ? <div className="egrid">{page.map((e) => {
            const g = going.get(e.id), past = isPast(e);
            return (
              <article key={e.id} className={`ecard${e.status === 'cancelled' ? ' off' : ''}`}>
                <DateStub date={e.starts_on} end={e.ends_on} />
                <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
                  <div className="row" style={{ gap: 6 }}><span className={`st k-${e.kind}`}>{KINDS[e.kind] ?? 'Other'}</span>{e.status === 'cancelled' && <span className="st cancelled">Cancelled</span>}{past && <span className="st closed">Past</span>}</div>
                  <Link className="nm" href={`/shows/${e.id}`}>{e.name}</Link>
                  <div className="ln">{e.venue} · {e.city} · {dateRange(e)}{e.lineup.length ? <><br />{e.lineup.join(', ')}</> : null}</div>
                  <div className="counts"><span><b>{e.going_count}</b> going</span><span><b>{wantN[e.id] ?? 0}</b> wants</span><span><b>{dropN[e.id] ?? 0}</b> drops</span></div>
                  {user && e.status === 'listed' && !past && <form action={setGoing.bind(null, e.id, g === undefined ? 'going' : 'off', here)}>
                    <SubmitButton className={`going${g !== undefined ? ' on' : ''}`} pendingText="…">{g !== undefined ? (g ? '✓ Going · can grab' : '✓ Going') : 'I’m going'}</SubmitButton>
                  </form>}
                </div>
              </article>);
          })}</div>
          : <div className="empty">
              <h2>{base.length ? 'Nothing matches' : when === 'past' ? 'No past shows yet' : 'No shows listed yet'}</h2>
              <p className="dim" style={{ margin: 0 }}>{base.length ? 'Try another type or date range, or clear the search.' : 'Add a show you’re going to. Wants and drops can then be tied to it, and everyone heading there can find each other.'}</p>
              {base.length ? <Link className="btn ghost" href="/shows">Clear filters</Link> : <Link className="btn" href="/shows/new">Add the first show</Link>}
            </div>}
        {list.length > n && <div className="row" style={{ justifyContent: 'center' }}><Link className="btn ghost" href={href({ n: n + PAGE })} scroll={false}>Load more</Link></div>}
      </div>
    </>
  );
}
