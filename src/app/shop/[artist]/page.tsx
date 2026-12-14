import type { Metadata } from 'next';
import Link from 'next/link';
import { currentUser, db } from '@/lib/supabase/server';
import { cleanSearch, liveDateFilter } from '@/lib/board';
import { ARTIST_COLS, LINK_LABEL, enrichArtist, photoCredit, slugify, type Artist } from '@/lib/artists';
import { SHOW_COLS, dateRange, doorsLabel, todayISO, type Show } from '@/lib/shows';
import { usd, fmtDate } from '@/lib/format';
import { Banner, Stamp, initials } from '@/components/ui';
import { DateStub } from '@/components/DateStub';
import { FollowButton, followedSet } from '@/components/FollowButton';
import { buildCatalog } from '@/lib/catalog';
import { isStockImage } from '@/lib/stockImages';

type Props = { params: Promise<{ artist: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Finds the band from the URL. Old links (spaces as dashes, apostrophes) still resolve. */
async function load(params: Props['params']) {
  const raw = decodeURIComponent((await params).artist);
  const slug = slugify(raw.replace(/-/g, ' '));
  const s = await db();
  const { data } = await s.from('artists').select(ARTIST_COLS).eq('slug', slug).limit(1).maybeSingle();
  const fallback = cleanSearch(raw.replace(/[-+]/g, ' '));
  return { s, slug, a: data as Artist | null, name: (data as Artist | null)?.name ?? fallback };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { a, name } = await load(params);
  const desc = a?.upcoming_count ? `${name} tour dates, merch wants and hero drops on MerchBabes.` : `Wants and hero drops for ${name} tour merch on MerchBabes.`;
  return { title: `${name} · tour dates & merch · MerchBabes`, description: desc, openGraph: a?.image_url ? { images: [a.image_url] } : undefined };
}

/** Band profile: who they are, where they're playing, and the merch people want or have. Pit Log links here. */
export default async function Band({ params, searchParams }: Props) {
  const [{ s, slug, a: row, name }, sp, user] = await Promise.all([load(params), searchParams, currentUser()]);
  let a = row;
  if (a) { const more = await enrichArtist(a); if (more) a = { ...a, ...more, image_url: more.image_url ?? a.image_url }; }
  if (a && isStockImage(a.image_url)) a = { ...a, image_url: null }; // never show a genre stand-in as the band's photo
  const key = name.toLowerCase(), t = todayISO();
  const esc = key.replace(/[\\%_]/g, (c) => `\\${c}`);
  const [{ data: wants }, { data: drops }, { data: tour }] = await Promise.all([
    s.from('wants').select('id,artist,item,max_cents,city,show_date,status').eq('status', 'open').ilike('artist', `%${name}%`).or(liveDateFilter(null)).order('created_at', { ascending: false }).limit(40),
    s.from('drops').select('id,artist,item,price_cents,qty,city,show_date,availability').eq('status', 'available').ilike('artist', `%${name}%`).order('created_at', { ascending: false }).limit(40),
    s.from('shows').select(`${SHOW_COLS},ticket_url,status_note,source`).in('status', ['listed', 'cancelled']).like('lineup_key', `%|${esc}|%`).or(`starts_on.gte.${t},ends_on.gte.${t}`).order('starts_on').limit(60),
  ]);
  // Tour merch catalog: what's been on the table at this band's shows (last 6 months and upcoming), plus drops.
  const since = new Date(Date.now() - 183 * 864e5).toISOString().slice(0, 10);
  const { data: recent } = await s.from('shows').select('id').neq('status', 'removed').like('lineup_key', `%|${esc}|%`).gte('starts_on', since).limit(300);
  const showIds = (recent ?? []).map((r: { id: string }) => r.id);
  const [{ data: seenPrices }, { data: seenStock }, { data: pastDrops }] = await Promise.all([
    showIds.length ? s.from('merch_prices').select('item,price_cents,created_at').in('show_id', showIds).limit(1000) : Promise.resolve({ data: [] }),
    showIds.length ? s.from('stock_reports').select('item,sold_out,show_id').in('show_id', showIds).limit(1000) : Promise.resolve({ data: [] }),
    s.from('drops').select('item,price_cents,photo_urls,created_at').ilike('artist', `%${name}%`).neq('status', 'removed').gte('created_at', since).limit(300),
  ]);
  const catalog = buildCatalog((seenPrices ?? []) as any[], (pastDrops ?? []) as any[], (seenStock ?? []) as any[]);
  const dates = (tour ?? []) as (Show & { ticket_url: string | null; status_note: string; source: string })[];
  const followed = await followedSet(s, user?.id, [name]);
  const here = `/shop/${slug || encodeURIComponent(key)}`;
  const enc = encodeURIComponent(name);
  const links = Object.entries(a?.links ?? {}).filter(([k, u]) => LINK_LABEL[k] && /^https:\/\//.test(u));

  return (
    <div className="wrap page" style={{ maxWidth: 1000 }}>
      <Link className="mono faint" href="/bands" style={{ textDecoration: 'none' }}>← Bands</Link>
      <Banner sp={sp} />
      <section className="band-head">
        <div className="band-img">{a?.image_url ? <img src={a.image_url} alt={`${name}`} referrerPolicy="no-referrer" /> : <span>{initials(name)}</span>}{photoCredit(a?.image_url) && <a className="credit" href={photoCredit(a?.image_url)!} target="_blank" rel="noopener noreferrer">Photo · Wikimedia Commons</a>}</div>
        <div style={{ minWidth: 0, display: 'grid', gap: 10, alignContent: 'end' }}>
          <span className="mono" style={{ color: 'var(--ember)' }}>{a?.genre || 'Band'}</span>
          <h1 style={{ fontSize: 'clamp(44px,8vw,96px)', overflowWrap: 'anywhere' }}>{name}</h1>
          <div className="counts" style={{ fontSize: 12 }}>
            <span><b>{dates.length}</b> upcoming date{dates.length === 1 ? '' : 's'}</span>
            <span><b>{(wants?.length ?? 0) + (drops?.length ?? 0)}</b> merch listings</span>
            {!!a?.followers && <span><b>{a.followers}</b> following here</span>}
          </div>
          <div className="row">
            <FollowButton artist={name} following={followed.has(key)} returnTo={here} signedIn={!!user} />
            {links.map(([k, u]) => <a key={k} className="btn ghost sm" href={u} target="_blank" rel="noopener noreferrer nofollow">{LINK_LABEL[k]}</a>)}
          </div>
        </div>
      </section>

      {a?.bio && <section className="panel">
        <p style={{ margin: 0, maxWidth: '75ch' }}>{a.bio}</p>
        {a.wiki_url && <a className="faint" href={a.wiki_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12 }}>From Wikipedia · CC BY-SA</a>}
      </section>}

      <div className="row"><Link className="btn" href={`/wants/new?artist=${enc}`}>Post a want for {name}</Link><Link className="btn ghost" href={`/drops/new?artist=${enc}`}>Post a drop for {name}</Link></div>

      {!!catalog.length && <section style={{ display: 'grid', gap: 10 }} id="merch">
        <h2>Tour merch · {catalog.length}</h2>
        <p className="dim" style={{ margin: 0 }}>Seen on the merch table at {name} shows and in hero drops over the last six months. Prices are the typical table price fans reported.</p>
        <div className="catalog">{catalog.map((c) => (
          <div key={c.key} className="cat-item">
            <div className="cat-ph">{c.photo ? <img src={c.photo} alt={`${name} ${c.name}`} loading="lazy" /> : <span>{initials(c.name)}</span>}</div>
            <div style={{ minWidth: 0, display: 'grid', gap: 2 }}>
              <b>{c.name}</b>
              <span className="dim" style={{ fontSize: 13 }}>{c.cents ? `About ${usd(c.cents)}` : 'Price not reported'} · seen {c.seen}×{c.soldOutAt ? ` · sold out at ${c.soldOutAt} show${c.soldOutAt === 1 ? '' : 's'}` : ''}</span>
              <Link className="mono" href={`/wants/new?artist=${enc}&item=${encodeURIComponent(c.name)}`} style={{ color: 'var(--ember)', fontSize: 11 }}>Want this →</Link>
            </div>
          </div>))}</div>
      </section>}

      <section style={{ display: 'grid', gap: 10 }}>
        <h2>Tour dates · {dates.length}</h2>
        {dates.length ? <div className="tour">{dates.map((e) => (
          <div key={e.id} className={`tour-row${e.status === 'cancelled' ? ' off' : ''}`}>
            <DateStub date={e.starts_on} end={e.ends_on} />
            <div style={{ minWidth: 0 }}>
              <Link href={`/shows/${e.id}`} className="t">{e.venue}</Link>
              <div className="s">{e.city} · {dateRange(e)}{e.doors ? ` · ${doorsLabel(e.doors)}` : ''}{e.going_count ? ` · ${e.going_count} going` : ''}</div>
              {(e.status === 'cancelled' || e.status_note) && <span className={`st ${e.status === 'cancelled' ? 'cancelled' : 'claimed'}`}>{e.status === 'cancelled' ? 'Cancelled' : e.status_note}</span>}
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Link className="btn ghost sm" href={`/shows/${e.id}`}>Merch &amp; who’s going</Link>
              {e.ticket_url && <a className="btn ghost sm" href={e.ticket_url} target="_blank" rel="noopener noreferrer">Tickets ›</a>}
            </div>
          </div>))}</div>
          : <p className="dim" style={{ margin: 0 }}>No upcoming dates listed. Tour dates are added automatically each morning; you can also <Link href={`/shows/new?artist=${enc}`} style={{ color: 'var(--ember)' }}>add a show</Link>.</p>}
      </section>

      <h2>Hero drops · {drops?.length ?? 0}</h2>
      {drops?.length ? <div className="list">{drops.map((d: any) => (
        <Link key={d.id} className="li" href={`/drops/${d.id}`}><div><div className="t">{d.item}</div><div className="s">{d.artist} · {usd(d.price_cents)} · qty {d.qty}{d.city ? ` · ${d.city}` : ''}{d.show_date ? ` · ${fmtDate(d.show_date)}` : ''}</div></div><Stamp s={d.availability} /></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>No drops for {name} right now.</p>}
      <h2>Fans want · {wants?.length ?? 0}</h2>
      {wants?.length ? <div className="list">{wants.map((w: any) => (
        <Link key={w.id} className="li" href={`/wants/${w.id}`}><div><div className="t">{w.item}</div><div className="s">{w.artist} · {w.max_cents ? `up to ${usd(w.max_cents)}` : 'any price'}{w.city ? ` · ${w.city}` : ''}{w.show_date ? ` · ${fmtDate(w.show_date)}` : ''}</div></div><Stamp s={w.status} /></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>No open wants for {name}. Going to a show? Post a drop and fans can claim it.</p>}
      {dates.some((e) => e.ticket_url) && <p className="faint" style={{ margin: 0, fontSize: 12 }}>Tour dates and ticket links from Ticketmaster.</p>}
    </div>
  );
}
