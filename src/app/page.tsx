import Link from 'next/link';
import { db } from '@/lib/supabase/server';
import { usd, fmtDate, ago } from '@/lib/format';
import { cleanSearch, liveDateFilter, searchFilter } from '@/lib/board';
import { Banner, Stamp, SIZES, initials } from '@/components/ui';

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
  const filtersOn = !!(size || maxDollars || avail || city || sort !== 'new');

  const s = await db();
  const search = searchFilter(q);
  const priceCol = tab === 'wants' ? 'max_cents' : 'price_cents';

  let list: any[] = [];
  if (tab === 'wants') {
    let qb = s.from('wants').select('id,artist,item,size,max_cents,show_name,city,show_date,photo_url,status,created_at')
      .eq('status', 'open').or(liveDateFilter(search));
    if (size) qb = qb.eq('size', size);
    if (maxDollars) qb = qb.lte('max_cents', maxDollars * 100);
    if (city) qb = qb.ilike('city', `%${city}%`);
    list = (await applySort(qb, sort, priceCol).limit(n)).data ?? [];
  } else {
    let qb = s.from('drops').select('id,artist,item,price_cents,qty,availability,sizes,show_name,city,show_date,photo_urls,status,created_at')
      .eq('status', 'available');
    if (search) qb = qb.or(search);
    if (size) qb = qb.contains('sizes', [size]);
    if (avail) qb = qb.eq('availability', avail);
    if (maxDollars) qb = qb.lte('price_cents', maxDollars * 100);
    if (city) qb = qb.ilike('city', `%${city}%`);
    list = (await applySort(qb, sort, priceCol).limit(n)).data ?? [];
  }

  const [{ count: wantCount }, { count: dropCount }, { data: fulfilled }] = await Promise.all([
    s.from('wants').select('id', { count: 'exact', head: true }).eq('status', 'open').or(liveDateFilter(null)),
    s.from('drops').select('id', { count: 'exact', head: true }).eq('status', 'available'),
    s.from('wants').select('id,artist,item,city').eq('status', 'fulfilled').order('created_at', { ascending: false }).limit(6),
  ]);

  const href = (over: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const base: Record<string, string | number | null> = { tab, q, size, max: maxDollars, avail, city, sort: sort === 'new' ? null : sort, ...over };
    for (const [k, v] of Object.entries(base)) if (v !== null && v !== '' && v !== undefined) p.set(k, String(v));
    const qs = p.toString();
    return qs ? `/?${qs}` : '/';
  };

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
        <div className="row"><Link className="btn" href="/wants/new">Post a want</Link><Link className="btn ghost" href="/drops/new">Post a hero drop</Link></div>
        <Banner sp={sp} />
      </div></section>

      <div className="wrap page">
        <nav className="tabs" aria-label="Board">
          <Link className={tab === 'wants' ? 'on' : ''} aria-current={tab === 'wants' ? 'page' : undefined} href={href({ tab: 'wants', avail: null, n: null })}>Fan wants · {wantCount ?? 0}</Link>
          <Link className={tab === 'drops' ? 'on' : ''} aria-current={tab === 'drops' ? 'page' : undefined} href={href({ tab: 'drops', n: null })}>Hero drops · {dropCount ?? 0}</Link>
        </nav>

        <form className="searchbar" role="search" action="/">
          <input type="hidden" name="tab" value={tab} />
          {size && <input type="hidden" name="size" value={size} />}
          {maxDollars && <input type="hidden" name="max" value={maxDollars} />}
          {avail && <input type="hidden" name="avail" value={avail} />}
          {city && <input type="hidden" name="city" value={city} />}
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
            <label className="f"><span>{tab === 'wants' ? 'Max bounty up to $' : 'Price up to $'}</span><input className="inp" id="f-max" name="max" inputMode="numeric" pattern="\d*" defaultValue={maxDollars ?? ''} placeholder="Any" /></label>
            {tab === 'drops' && <label className="f"><span>Availability</span><select className="inp" id="f-avail" name="avail" defaultValue={avail}><option value="">Any</option><option value="in_hand">In hand now</option><option value="planned">Grabbing at a show</option></select></label>}
            <label className="f"><span>City</span><input className="inp" id="f-city" name="city" defaultValue={city} placeholder="Philadelphia" /></label>
            <label className="f"><span>Sort</span><select className="inp" id="f-sort" name="sort" defaultValue={sort}><option value="new">Newest</option><option value="show">Show date, soonest</option><option value="price_low">Price, low to high</option><option value="price_high">Price, high to low</option></select></label>
            <div className="row" style={{ alignSelf: 'end' }}><button className="btn sm" type="submit">Apply</button>{filtersOn && <Link className="btn ghost sm" href={`/?tab=${tab}${q ? `&q=${encodeURIComponent(q)}` : ''}`}>Clear</Link>}</div>
          </form>
        </details>

        {list.length ? <div className="grid">{list.map((x) => tab === 'wants' ? (
          <Link key={x.id} className="card" href={`/wants/${x.id}`}>
            <div className="ph"><span className="ini">{initials(x.artist)}</span>{x.photo_url && <img alt="" src={x.photo_url} loading="lazy" />}<Stamp s={x.status} /></div>
            <div className="bd"><div className="art">{x.artist}</div><div style={{ fontWeight: 600 }}>{x.item}</div>
              <div className="meta">{[x.show_name, x.city, fmtDate(x.show_date)].filter(Boolean).join(' · ') || 'Any show'}</div>
              <div className="foot"><span className="price">{x.max_cents ? usd(x.max_cents) : 'Open'}</span><span className="mono faint">{x.size !== 'None' ? `${x.size} · ` : ''}{ago(x.created_at)}</span></div></div>
          </Link>) : (
          <Link key={x.id} className="card" href={`/drops/${x.id}`}>
            <div className="ph"><span className="ini">{initials(x.artist)}</span>{x.photo_urls?.[0] && <img alt="" src={x.photo_urls[0]} loading="lazy" />}<Stamp s={x.availability} /></div>
            <div className="bd"><div className="art">{x.artist}</div><div style={{ fontWeight: 600 }}>{x.item}</div>
              <div className="meta">{[x.show_name, x.city, fmtDate(x.show_date)].filter(Boolean).join(' · ') || 'Ships from the hero'}</div>
              <div className="foot"><span className="price">{usd(x.price_cents)}</span><span className="mono faint">{x.sizes?.length ? `${x.sizes.join('/')} · ` : ''}qty {x.qty} · {ago(x.created_at)}</span></div></div>
          </Link>))}</div>
        : <div className="empty">
            <h2>{q || filtersOn ? 'Nothing matches' : tab === 'wants' ? 'No open wants yet' : 'No drops yet'}</h2>
            <p className="dim" style={{ margin: 0 }}>{q || filtersOn ? 'Try fewer filters or a different search.' : tab === 'wants' ? 'Post the first: the artist, the item, the show, and what you’ll pay.' : 'Heading to a show, or holding extras? List them with a price and quantity.'}</p>
            {q || filtersOn ? <Link className="btn ghost" href={`/?tab=${tab}`}>Clear search and filters</Link> : <Link className="btn" href={tab === 'wants' ? '/wants/new' : '/drops/new'}>{tab === 'wants' ? 'Post a want' : 'Post a drop'}</Link>}
          </div>}

        {list.length === n && n < MAX && <div className="row" style={{ justifyContent: 'center' }}><Link className="btn ghost" href={href({ n: n + PAGE })} scroll={false}>Load more</Link></div>}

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
