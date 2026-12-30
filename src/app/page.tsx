import Link from 'next/link';
import { currentUser, db } from '@/lib/supabase/server';
import { CITIES, geo, miles } from '@/lib/cities';
import { bandHref } from '@/lib/slug';
import { allOf, cleanSearch, liveDateFilter, searchFilter } from '@/lib/board';
import { Banner, SIZES } from '@/components/ui';
import { WantCard, DropCard } from '@/components/ListingCards';
import { DateStub } from '@/components/DateStub';
import { saveSearch } from '@/app/actions/searches';
import { SubmitButton } from '@/components/SubmitButton';
import { todayISO, dateRange, type Show } from '@/lib/shows';
import { HOME_CITY, noJazz } from '@/lib/region';
import { hotShows } from '@/lib/hot';

type SP = Promise<Record<string, string | string[] | undefined>>;
const PAGE = 24, MAX = 96;
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export default async function Board({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const tab = sp.tab === 'drops' ? 'drops' : 'wants';
  const q = cleanSearch(str(sp.q));
  const size = SIZES.includes(str(sp.size)) ? str(sp.size) : '';
  const maxDollars = /^\d{1,5}$/.test(str(sp.max)) ? parseInt(str(sp.max), 10) : null;
  const avail = ['planned', 'in_hand'].includes(str(sp.avail)) ? str(sp.avail) : '';
  const city = cleanSearch(str(sp.city));
  const sort = ['new', 'show', 'price_low', 'price_high'].includes(str(sp.sort)) ? str(sp.sort) : 'new';
  const n = Math.min(MAX, Math.max(PAGE, parseInt(str(sp.n), 10) || PAGE));
  const near = ['25', '50', '100', '250'].includes(str(sp.near)) ? str(sp.near) : '';
  const filtersOn = !!(size || maxDollars || avail || city || near || sort !== 'new');

  const [s, user] = await Promise.all([db(), currentUser()]);
  const [{ data: me }, { data: blockRows }] = user ? await Promise.all([
    s.from('profiles').select('home_metro').eq('id', user.id).maybeSingle(),
    s.from('blocks').select('blocked').eq('blocker', user.id).limit(200),
  ]) : [{ data: null }, { data: null }];
  // People you've blocked drop off your board.
  const hidden = ((blockRows ?? []) as { blocked: string }[]).map((b) => b.blocked);
  const notIn = hidden.length ? `(${hidden.join(',')})` : null;
  const home = geo((me as { home_metro?: string } | null)?.home_metro);
  // Distance filter: every known city within range, matched on its name ("Camden" matches "Camden, NJ").
  const nearOr = near && home ? CITIES.filter((c) => miles(home, c) <= +near).map((c) => `city.ilike.${c.n.split(',')[0].replace(/[*%_]/g, '')}*`).join(',') : '';
  const search = searchFilter(q);
  const priceCol = tab === 'wants' ? 'max_cents' : 'price_cents';

  let list: any[] = [];
  if (tab === 'wants') {
    let qb = s.from('wants').select('id,artist,item,size,max_cents,show_name,city,show_date,photo_url,status,created_at')
      .eq('status', 'open').or(liveDateFilter(search, nearOr));
    if (size) qb = qb.eq('size', size);
    if (notIn) qb = qb.not('owner_id', 'in', notIn);
    if (maxDollars) qb = qb.lte('max_cents', maxDollars * 100);
    if (city) qb = qb.ilike('city', `%${city}%`);
    list = (await applySort(qb, sort, priceCol).limit(n)).data ?? [];
  } else {
    let qb = s.from('drops').select('id,artist,item,price_cents,qty,availability,sizes,show_name,city,show_date,photo_urls,status,created_at')
      .eq('status', 'available');
    if (search || nearOr) qb = qb.or(allOf(search, nearOr));
    if (size) qb = qb.contains('sizes', [size]);
    if (notIn) qb = qb.not('hero_id', 'in', notIn);
    if (avail) qb = qb.eq('availability', avail);
    if (maxDollars) qb = qb.lte('price_cents', maxDollars * 100);
    if (city) qb = qb.ilike('city', `%${city}%`);
    list = (await applySort(qb, sort, priceCol).limit(n)).data ?? [];
  }

  const t = todayISO();
  // A search also finds bands and shows, so "Ghost" leads to the band page and its tour dates.
  const [{ data: bandHits }, { data: showHits }] = q ? await Promise.all([
    s.from('artists').select('name,upcoming_count,image_url').ilike('name', `%${q}%`).order('upcoming_count', { ascending: false }).limit(6),
    s.from('shows').select('id,name,starts_on,ends_on,city,venue').eq('status', 'listed')
      .or(allOf(`starts_on.gte.${t},ends_on.gte.${t}`, `name.ilike.*${q}*,lineup_key.like.*${q.toLowerCase()}*,venue.ilike.*${q}*`)).order('starts_on').limit(4),
  ]) : [{ data: null }, { data: null }];
  const [{ count: wantCount }, { count: dropCount }, { data: fulfilled }, hot, { data: soonest }] = await Promise.all([
    s.from('wants').select('id', { count: 'exact', head: true }).eq('status', 'open').or(liveDateFilter(null)),
    s.from('drops').select('id', { count: 'exact', head: true }).eq('status', 'available'),
    s.from('wants').select('id,artist,item,city').eq('status', 'fulfilled').order('created_at', { ascending: false }).limit(6),
    hotShows(s, 6),
    noJazz(s.from('shows').select('id,name,starts_on,ends_on,venue,city,going_count').eq('status', 'listed').or(allOf(`starts_on.gte.${t},ends_on.gte.${t}`, HOME_CITY)) as any).order('starts_on').limit(12),
  ]);
  // The strip leads with shows fans here are into, and fills up with the next ones in the home states.
  type Up = Pick<Show, 'id' | 'name' | 'starts_on' | 'ends_on' | 'venue' | 'city' | 'going_count'> & { wants?: number; followed?: string | null };
  const upcoming: Up[] = [...hot, ...((soonest ?? []) as Up[]).filter((e) => !hot.some((h) => h.id === e.id))].slice(0, 6);

  const href = (over: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const base: Record<string, string | number | null> = { tab, q, size, max: maxDollars, avail, city, near: near || null, sort: sort === 'new' ? null : sort, ...over };
    for (const [k, v] of Object.entries(base)) if (v !== null && v !== '' && v !== undefined) p.set(k, String(v));
    const qs = p.toString();
    return qs ? `/?${qs}` : '/';
  };

  // An empty board (launch week, or a quiet tab) leads with what's coming up instead of a blank grid.
  const emptyBoard = !list.length && !q && !filtersOn;
  const circuit = upcoming.length ? (
        <section style={{ display: 'grid', gap: 10 }} aria-label="Upcoming shows">
          <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ fontSize: 28 }}>On the circuit</h2><Link className="mono" href="/shows" style={{ color: 'var(--ember)' }}>All shows →</Link></div>
          {hot.length > 0 && <p className="faint" style={{ margin: 0, fontSize: 13 }}>Shows fans here are into, then the next ones coming up.</p>}
          <div className="circuit">{upcoming.map((e) => (
            <Link key={e.id} href={`/shows/${e.id}`}><DateStub date={e.starts_on} end={e.ends_on} /><div style={{ minWidth: 0 }}><div className="display" style={{ fontSize: 22 }}>{e.name}</div><div className="dim" style={{ fontSize: 13 }}>{e.city} · {dateRange(e)} · {e.followed ? `Fans follow ${e.followed}` : `${e.wants ? `${e.wants} want${e.wants === 1 ? '' : 's'} · ` : ''}${e.going_count} going`}</div></div></Link>))}</div>
        </section>
  ) : null;

  return (
    <>
      <section className="stage"><div className="wrap page" style={{ paddingBottom: 0, gap: 14 }}>
        <span className="mono" style={{ color: 'var(--ember)' }}>No. 001 — The Board</span>
        <h1 className="hero-h1">Can’t make the show? <span style={{ color: 'var(--ember)' }}>A fan in the pit</span> can.</h1>
        <ol className="how" aria-label="How it works">
          <li><b>Post a want</b> with the item and your max price.</li>
          <li><b>A hero at the show</b> offers to grab it.</li>
          <li><b>Confirm it arrived.</b> You both earn reputation.</li>
        </ol>
        {/* Signed out: one button per side of the board, no jargon. Heroes start from the show they're going to. */}
        <div className="row">{user
          ? <><Link className="btn" href="/wants/new">Post a want</Link><Link className="btn ghost" href="/drops/new">Post a drop</Link></>
          : <><Link className="btn" href="/wants/new">Post a want</Link><Link className="btn ghost" href="/shows">I’m going to a show</Link></>}</div>
        {!user && <div className="pitch" aria-label="Why MerchBabes">
          <div><b>Follow your bands</b><span>Tour dates load in on their own. Get a heads-up when a band you follow books a show near you, or a fan drops their merch.</span></div>
          <div><b>Going anyway? Be a hero.</b><span>Say you’re going and that you can grab. Fans ask you directly, you agree a price, and you both earn reputation.</span></div>
          <div><b>Show night mode</b><span>On show day: what fans want, who you’re handing off to, and a live price board for the merch table.</span></div>
          <div><b>Logs with Pit Log</b><span>Track shows on thepitlog.com? Link it and your shows show up here too.</span></div>
        </div>}
        {!user && <p className="faint" style={{ margin: 0, fontSize: 13 }}>Free during beta, for fans 18 and over. Starting with shows in PA, NJ, NY, DE, MD and DC. Deals are arranged directly between fans, and meeting at the show is safest. <Link href="/login" style={{ color: 'var(--ember)' }}>Sign in or join</Link> · <Link href="/rules" style={{ color: 'var(--ember)' }}>House rules</Link></p>}
        <Banner sp={sp} />
      </div></section>

      <div className="wrap page">
        <nav className="tabs" aria-label="Board">
          <Link className={tab === 'wants' ? 'on' : ''} aria-current={tab === 'wants' ? 'page' : undefined} href={href({ tab: 'wants', avail: null, n: null })}>Fan wants{wantCount ? ` · ${wantCount}` : ''}</Link>
          <Link className={tab === 'drops' ? 'on' : ''} aria-current={tab === 'drops' ? 'page' : undefined} href={href({ tab: 'drops', n: null })}>Hero drops{dropCount ? ` · ${dropCount}` : ''}</Link>
        </nav>

        <form className="searchbar" role="search" action="/">
          <input type="hidden" name="tab" value={tab} />
          {size && <input type="hidden" name="size" value={size} />}
          {maxDollars && <input type="hidden" name="max" value={maxDollars} />}
          {avail && <input type="hidden" name="avail" value={avail} />}
          {city && <input type="hidden" name="city" value={city} />}
          {near && <input type="hidden" name="near" value={near} />}
          {sort !== 'new' && <input type="hidden" name="sort" value={sort} />}
          <label className="sr-only" htmlFor="q">Search artist, item, show or city</label>
          <input className="inp" id="q" name="q" type="search" defaultValue={q} placeholder="Search artist, item, show, city" />
          <button className="btn ghost" type="submit">Search</button>
        </form>

        <details className="filters" open={filtersOn}>
          <summary className="mono">Filters & sort{filtersOn ? ' · on' : ''}</summary>
          <form action="/" className="filter-grid">
            <input type="hidden" name="tab" value={tab} />
            {q && <input type="hidden" name="q" value={q} />}
            <label className="f"><span>Size</span><select className="inp" id="f-size" name="size" defaultValue={size}><option value="">Any size</option>{SIZES.filter((x) => x !== 'None').map((x) => <option key={x}>{x}</option>)}</select></label>
            <label className="f"><span>{tab === 'wants' ? 'Max price up to $' : 'Price up to $'}</span><input className="inp" id="f-max" name="max" inputMode="numeric" pattern="\d*" defaultValue={maxDollars ?? ''} placeholder="Any" /></label>
            {tab === 'drops' && <label className="f"><span>Availability</span><select className="inp" id="f-avail" name="avail" defaultValue={avail}><option value="">Any</option><option value="in_hand">In hand now</option><option value="planned">Grabbing at a show</option></select></label>}
            <label className="f"><span>City</span><input className="inp" id="f-city" name="city" defaultValue={city} placeholder="Philadelphia" /></label>
            {home && <label className="f"><span>Near {home.n}</span><select className="inp" id="f-near" name="near" defaultValue={near}><option value="">Anywhere</option>{['25', '50', '100', '250'].map((d) => <option key={d} value={d}>Within {d} mi</option>)}</select></label>}
            <label className="f"><span>Sort</span><select className="inp" id="f-sort" name="sort" defaultValue={sort}><option value="new">Newest</option><option value="show">Show date, soonest</option><option value="price_low">Price, low to high</option><option value="price_high">Price, high to low</option></select></label>
            <div className="row" style={{ alignSelf: 'end' }}><button className="btn sm" type="submit">Apply</button>{filtersOn && <Link className="btn ghost sm" href={`/?tab=${tab}${q ? `&q=${encodeURIComponent(q)}` : ''}`}>Clear</Link>}</div>
          </form>
        </details>

        {user && (q || size || maxDollars) && <form action={saveSearch} className="savesearch">
          <input type="hidden" name="words" value={q} /><input type="hidden" name="size" value={size} />
          {maxDollars && <input type="hidden" name="max" value={maxDollars} />}<input type="hidden" name="kind" value={tab} />
          <input type="hidden" name="back" value={href({})} />
          <span className="dim">Want a heads-up when new {tab === 'drops' ? 'drops' : 'wants'} like this go up?</span>
          <SubmitButton className="btn ghost sm" pendingText="Saving…">Save this search</SubmitButton>
        </form>}

        {!!(bandHits?.length || showHits?.length) && <div className="hits">
          {!!bandHits?.length && <div className="row" style={{ gap: 6 }}><span className="mono faint" style={{ fontSize: 11 }}>Bands</span>{(bandHits as { name: string; upcoming_count: number }[]).map((b) => <Link key={b.name} className="chip" href={bandHref(b.name)}>{b.name}{b.upcoming_count ? <b>{b.upcoming_count} dates</b> : null}</Link>)}</div>}
          {!!showHits?.length && <div className="row" style={{ gap: 6 }}><span className="mono faint" style={{ fontSize: 11 }}>Shows</span>{(showHits as Pick<Show, 'id' | 'name' | 'starts_on' | 'ends_on' | 'city'>[]).map((e) => <Link key={e.id} className="chip" href={`/shows/${e.id}`}>{e.name}<b>{e.city} · {dateRange(e)}</b></Link>)}</div>}
        </div>}

        {emptyBoard && circuit}

        {list.length ? <div className="grid">{list.map((x) => tab === 'wants' ? <WantCard key={x.id} w={x} /> : <DropCard key={x.id} d={x} />)}</div>
        : <div className="empty">
            <h2>{q || filtersOn ? 'Nothing matches' : tab === 'wants' ? 'Be the first want on the board' : 'Be the first drop on the board'}</h2>
            <p className="dim" style={{ margin: 0 }}>{q || filtersOn ? 'Try fewer filters or a different search.' : tab === 'wants' ? 'Can’t make one of the shows above? Post what you want from the merch table and what you’ll pay. Fans going get an alert.' : 'Going to one of the shows above, or holding extras? List them with a price and quantity.'}</p>
            {q || filtersOn ? <Link className="btn ghost" href={`/?tab=${tab}`}>Clear search and filters</Link> : <Link className="btn" href={tab === 'wants' ? '/wants/new' : '/drops/new'}>{tab === 'wants' ? 'Post a want' : 'Post a drop'}</Link>}
          </div>}

        {list.length === n && n < MAX && <div className="row" style={{ justifyContent: 'center' }}><Link className="btn ghost" href={href({ n: n + PAGE })} scroll={false}>Load more</Link></div>}

        {!emptyBoard && circuit}

        {!!fulfilled?.length && <section style={{ display: 'grid', gap: 10 }} aria-label="Recently fulfilled">
          <h2 style={{ fontSize: 28 }}>Recently fulfilled</h2>
          <div className="strip">{fulfilled.map((f: any) => (
            <Link key={f.id} className="strip-item" href={`/wants/${f.id}`}><span className="st fulfilled">Fulfilled</span><b>{f.artist}</b><span className="dim">{f.item}{f.city ? ` · ${f.city}` : ''}</span></Link>))}</div>
        </section>}
      </div>
    </>
  );
}

function applySort(qb: any, sort: string, priceCol: string) {
  if (sort === 'show') return qb.order('show_date', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false });
  if (sort === 'price_low') return qb.order(priceCol, { ascending: true, nullsFirst: false });
  if (sort === 'price_high') return qb.order(priceCol, { ascending: false, nullsFirst: false });
  return qb.order('created_at', { ascending: false });
}
