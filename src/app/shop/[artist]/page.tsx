import type { Metadata } from 'next';
import Link from 'next/link';
import { db } from '@/lib/supabase/server';
import { cleanSearch, liveDateFilter } from '@/lib/board';
import { usd, fmtDate } from '@/lib/format';
import { Stamp } from '@/components/ui';

type Props = { params: Promise<{ artist: string }> };
const nameOf = async (params: Props['params']) => cleanSearch(decodeURIComponent((await params).artist).replace(/[-+]/g, ' '));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await nameOf(params);
  return { title: `${a} merch · MerchBabes`, description: `Wants and hero drops for ${a} tour merch on MerchBabes.` };
}

/** Landing page for one artist, e.g. merchbabes.com/shop/ghost. Pit Log links here from a tour. */
export default async function Shop({ params }: Props) {
  const a = await nameOf(params);
  const s = await db();
  const [{ data: wants }, { data: drops }] = await Promise.all([
    s.from('wants').select('id,artist,item,max_cents,city,show_date,status').eq('status', 'open').ilike('artist', `%${a}%`).or(liveDateFilter(null)).order('created_at', { ascending: false }).limit(40),
    s.from('drops').select('id,artist,item,price_cents,qty,city,show_date,availability').eq('status', 'available').ilike('artist', `%${a}%`).order('created_at', { ascending: false }).limit(40),
  ]);
  const enc = encodeURIComponent(a);
  return (
    <div className="wrap page" style={{ maxWidth: 960 }}>
      <span className="mono" style={{ color: 'var(--ember)' }}>Artist page</span>
      <h1>{a || 'Artist'} merch</h1>
      <div className="row"><Link className="btn" href={`/wants/new?artist=${enc}`}>Post a want for {a}</Link><Link className="btn ghost" href={`/drops/new?artist=${enc}`}>Post a drop for {a}</Link></div>
      <h2>Hero drops · {drops?.length ?? 0}</h2>
      {drops?.length ? <div className="list">{drops.map((d: any) => (
        <Link key={d.id} className="li" href={`/drops/${d.id}`}><div><div className="t">{d.item}</div><div className="s">{d.artist} · {usd(d.price_cents)} · qty {d.qty}{d.city ? ` · ${d.city}` : ''}{d.show_date ? ` · ${fmtDate(d.show_date)}` : ''}</div></div><Stamp s={d.availability} /></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>No drops for {a} right now.</p>}
      <h2>Fans want · {wants?.length ?? 0}</h2>
      {wants?.length ? <div className="list">{wants.map((w: any) => (
        <Link key={w.id} className="li" href={`/wants/${w.id}`}><div><div className="t">{w.item}</div><div className="s">{w.artist} · {w.max_cents ? `up to ${usd(w.max_cents)}` : 'open bounty'}{w.city ? ` · ${w.city}` : ''}{w.show_date ? ` · ${fmtDate(w.show_date)}` : ''}</div></div><Stamp s={w.status} /></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>No open wants for {a}. Going to a show? Post a drop and fans can claim it.</p>}
    </div>
  );
}
