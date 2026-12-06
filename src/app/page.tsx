import Link from 'next/link';
import { db } from '@/lib/supabase/server';
import { usd, fmtDate } from '@/lib/format';
import { Banner, Stamp, initials } from '@/components/ui';

type SP = Promise<Record<string, string | string[] | undefined>>;
/** PostgREST filter strings treat , ( ) as syntax, so strip them from search text. */
const clean = (q: string) => q.replace(/[,()*%\\:"']/g, ' ').trim().slice(0, 60);

export default async function Board({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const tab = sp.tab === 'drops' ? 'drops' : 'wants';
  const q = clean(typeof sp.q === 'string' ? sp.q : '');
  const s = await db();
  const like = `%${q}%`;
  const search = q ? `artist.ilike.${like},item.ilike.${like},city.ilike.${like},show_name.ilike.${like}` : null;

  let wants: any[] = [], drops: any[] = [];
  if (tab === 'wants') {
    let qb = s.from('wants').select('id,artist,item,size,max_cents,show_name,city,show_date,photo_url,status').in('status', ['open', 'claimed']).order('created_at', { ascending: false }).limit(60);
    if (search) qb = qb.or(search);
    wants = (await qb).data ?? [];
  } else {
    let qb = s.from('drops').select('id,artist,item,price_cents,qty,availability,show_name,city,show_date,photo_urls,status').eq('status', 'available').order('created_at', { ascending: false }).limit(60);
    if (search) qb = qb.or(search);
    drops = (await qb).data ?? [];
  }

  return (
    <>
      <section className="stage"><div className="wrap page" style={{ paddingBottom: 0 }}>
        <span className="mono" style={{ color: 'var(--ember)' }}>No. 001 — The Board</span>
        <h1 style={{ fontSize: 'clamp(52px,10vw,120px)' }}>Can’t make the show?<br /><span style={{ color: 'var(--ember)' }}>A fan in the pit</span> can.</h1>
        <p className="dim" style={{ maxWidth: '58ch', margin: 0, fontSize: 17 }}>Post what you’re after and a fan going to that show grabs it. You pay up front, the money is held, and the hero is paid only when it arrives.</p>
        <div className="row"><Link className="btn" href="/wants/new">Post a want</Link><Link className="btn ghost" href="/drops/new">Post a hero drop</Link></div>
        <Banner sp={sp} />
      </div></section>
      <div className="wrap page">
        <nav className="tabs" aria-label="Board">
          <Link className={tab === 'wants' ? 'on' : ''} href="/?tab=wants">Fan wants</Link>
          <Link className={tab === 'drops' ? 'on' : ''} href="/?tab=drops">Hero drops</Link>
        </nav>
        <form className="row" role="search">
          <input type="hidden" name="tab" value={tab} />
          <input className="inp" style={{ flex: 1, minWidth: 200 }} id="q" name="q" type="search" defaultValue={q} placeholder="Search artist, item, show, city" />
          <button className="btn ghost" type="submit">Search</button>
        </form>
        {tab === 'wants' ? (wants.length ? <div className="grid">{wants.map((w) => (
          <Link key={w.id} className="card" href={`/wants/${w.id}`}>
            <div className="ph"><span className="ini">{initials(w.artist)}</span>{w.photo_url && <img alt="" src={w.photo_url} loading="lazy" />}<Stamp s={w.status} /></div>
            <div className="bd"><div className="art">{w.artist}</div><div style={{ fontWeight: 600 }}>{w.item}</div>
              <div className="meta">{[w.show_name, w.city, fmtDate(w.show_date)].filter(Boolean).join(' · ') || 'Any show'}</div>
              <div className="foot"><span className="price">{w.max_cents ? usd(w.max_cents) : 'Open'}</span><span className="mono faint">{w.size !== 'None' ? `Size ${w.size}` : ''}</span></div></div>
          </Link>))}</div>
          : <div className="empty"><h2>{q ? 'Nothing matches' : 'No open wants yet'}</h2><p className="dim" style={{ margin: 0 }}>{q ? 'Try a different search.' : 'Post the first: the artist, the item, the show, and what you’ll pay.'}</p><Link className="btn" href="/wants/new">Post a want</Link></div>)
        : (drops.length ? <div className="grid">{drops.map((d) => (
          <Link key={d.id} className="card" href={`/drops/${d.id}`}>
            <div className="ph"><span className="ini">{initials(d.artist)}</span>{d.photo_urls?.[0] && <img alt="" src={d.photo_urls[0]} loading="lazy" />}<Stamp s={d.availability} /></div>
            <div className="bd"><div className="art">{d.artist}</div><div style={{ fontWeight: 600 }}>{d.item}</div>
              <div className="meta">{[d.show_name, d.city, fmtDate(d.show_date)].filter(Boolean).join(' · ') || 'Ships from the hero'}</div>
              <div className="foot"><span className="price">{usd(d.price_cents)}</span><span className="mono faint">Qty {d.qty}</span></div></div>
          </Link>))}</div>
          : <div className="empty"><h2>{q ? 'Nothing matches' : 'No drops yet'}</h2><p className="dim" style={{ margin: 0 }}>{q ? 'Try a different search.' : 'Heading to a show, or holding extras? List them with a price and quantity.'}</p><Link className="btn" href="/drops/new">Post a drop</Link></div>)}
      </div>
    </>
  );
}
