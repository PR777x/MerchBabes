import Link from 'next/link';
import { db, requireUser } from '@/lib/supabase/server';
import { people } from '@/lib/people';
import { directHandedOff } from '@/app/actions/orders';
import { answerAsk } from '@/app/actions/showday';
import { addBoothPhotos } from '@/app/actions/shows';
import { dateRange, timeLabel, todayISO, type Show } from '@/lib/shows';
import { usd } from '@/lib/format';
import { Banner, Who } from '@/components/ui';
import { PriceBoard, type Price } from '@/components/PriceBoard';
import { PhotoPicker } from '@/components/PhotoPicker';
import { SubmitButton } from '@/components/SubmitButton';
import { ShoppingList, type ListItem } from '@/components/ShoppingList';
import { enterHandoffCode } from '@/app/actions/deals';
import { soldOut, type Stock } from '@/components/PriceBoard';

export const metadata = { title: 'Show night · MerchBabes' };

/** Show night: everything a hero needs at the venue, on one screen. */
export default async function Tonight({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/tonight');
  const sp = await searchParams;
  const s = await db(), t = todayISO();
  const { data: going } = await s.from('show_going').select('can_grab,shows(id,name,lineup,starts_on,ends_on,doors,venue,city,status,source)').eq('user_id', user.id);
  const all = ((going ?? []) as unknown as { can_grab: boolean; shows: Show | null }[]).filter((g) => g.shows && g.shows.status === 'listed');
  const tonight = all.filter((g) => g.shows!.starts_on <= t && (g.shows!.ends_on ?? g.shows!.starts_on) >= t);
  const next = all.filter((g) => g.shows!.starts_on > t).sort((a, b) => a.shows!.starts_on.localeCompare(b.shows!.starts_on))[0];

  if (!tonight.length) return (
    <div className="wrap page" style={{ maxWidth: 760 }}>
      <span className="mono" style={{ color: 'var(--ember)' }}>Show night</span>
      <h1>No show tonight</h1>
      <Banner sp={sp} />
      <p className="dim" style={{ margin: 0 }}>On the day of a show you’re going to, this screen pulls together every want for it, asks sent to you, your deals to hand off, and the merch table price board.</p>
      {next ? <Link className="li" href={`/shows/${next.shows!.id}`}><div><div className="t">Next up: {next.shows!.name}</div><div className="s">{next.shows!.venue} · {next.shows!.city} · {dateRange(next.shows!)}</div></div><span className="mono faint">Open →</span></Link>
        : <Link className="btn" href="/shows">Find a show</Link>}
    </div>
  );

  const showIds = tonight.map((g) => g.shows!.id);
  const [{ data: tied }, { data: asks }, { data: prices }, { data: myOrders }, { data: stock }] = await Promise.all([
    s.from('wants').select('id,owner_id,artist,item,size,max_cents,show_id').in('show_id', showIds).eq('status', 'open').neq('owner_id', user.id).limit(100),
    s.from('hero_requests').select('id,show_id,fan_id,item,size,max_cents,note').in('show_id', showIds).eq('hero_id', user.id).eq('status', 'open'),
    s.from('merch_prices').select('id,show_id,user_id,item,price_cents,note,created_at').in('show_id', showIds).order('created_at', { ascending: false }).limit(200),
    s.from('orders').select('id,title,buyer_id,want_id,drop_id,status,mode,size,item_cents').eq('seller_id', user.id).eq('status', 'awaiting_handoff').limit(50),
    s.from('stock_reports').select('show_id,item,size,sold_out,created_at').in('show_id', showIds).order('created_at', { ascending: false }).limit(300),
  ]);
  // Your deals for tonight: direct deals whose want or drop is tied to tonight's show.
  const wIds = (myOrders ?? []).map((o: any) => o.want_id).filter(Boolean), dIds = (myOrders ?? []).map((o: any) => o.drop_id).filter(Boolean);
  const [{ data: ow }, { data: od }] = await Promise.all([
    wIds.length ? s.from('wants').select('id,show_id,show_date').in('id', wIds) : Promise.resolve({ data: [] }),
    dIds.length ? s.from('drops').select('id,show_id,show_date').in('id', dIds) : Promise.resolve({ data: [] }),
  ]);
  const src = new Map<string, any>([...(ow ?? []), ...(od ?? [])].map((x: any) => [x.id, x]));
  const runs = (myOrders ?? []).filter((o: any) => { const x = src.get(o.want_id ?? o.drop_id); return x && (showIds.includes(x.show_id) || x.show_date === t); });
  const { names, handles } = await people([...(tied ?? []).map((w: any) => w.owner_id), ...(asks ?? []).map((a: any) => a.fan_id), ...runs.map((o: any) => o.buyer_id), ...(prices ?? []).map((p: any) => p.user_id)]);
  const P = { names, handles };
  // Shopping list: tonight's deals merged by item and size.
  const merged = new Map<string, ListItem>();
  for (const o of runs as any[]) {
    const size = o.size && o.size !== 'None' ? o.size : '';
    const k = `${o.title.trim().toLowerCase()}|${size}`;
    const e: ListItem = merged.get(k) ?? { key: k, label: o.title, size, qty: 0, cents: 0, who: [] };
    e.qty += 1; e.cents += o.item_cents ?? 0; e.who.push(names[o.buyer_id] ?? 'a fan');
    merged.set(k, e);
  }
  const shopping = [...merged.values()].sort((a, b) => b.qty - a.qty || a.label.localeCompare(b.label));

  return (
    <div className="wrap page" style={{ maxWidth: 820 }}>
      <span className="mono" style={{ color: 'var(--ember)' }}>Show night</span>
      <Banner sp={sp} />
      {tonight.map(({ shows: e, can_grab }) => {
        const id = e!.id, path = '/tonight';
        const wants = (tied ?? []).filter((w: any) => w.show_id === id), myAsks = (asks ?? []).filter((a: any) => a.show_id === id);
        return (
          <div key={id} style={{ display: 'grid', gap: 18 }}>
            <div><h1 style={{ fontSize: 'clamp(40px,8vw,72px)' }}>{e!.name}</h1>
              <div className="dim">{e!.venue} · {e!.city}{e!.doors ? ` · ${timeLabel(e!)}` : ''} · <Link href={`/shows/${id}`} style={{ color: 'var(--ember)' }}>Full show page</Link></div></div>

            {!!shopping.length && <section className="panel" id="shopping">
              <h2>Shopping list · {shopping.reduce((a, i) => a + i.qty, 0)}</h2>
              <p className="dim" style={{ margin: 0 }}>Everything you agreed to grab tonight, merged by item and size. Tick things off in line.</p>
              {(() => { const g = soldOut(((stock ?? []) as (Stock & { show_id: string })[]).filter((x) => showIds.includes(x.show_id))); const hit = shopping.filter((i) => [...g.values()].some((v) => i.label.toLowerCase().includes(v.item.toLowerCase()) && (v.sizes.includes('') || v.sizes.includes(i.size)))); return hit.length ? <div className="scam" role="note"><b>Heads up:</b> someone reported {hit.map((i) => `${i.label}${i.size ? ` (${i.size})` : ''}`).join(', ')} sold out. Check the price board and message those fans.</div> : null; })()}
              <ShoppingList items={shopping} storeKey={`mb-shop-${t}`} />
            </section>}

            {!!runs.length && <section className="panel">
              <h2>Hand these off · {runs.length}</h2>
              <p className="dim" style={{ margin: 0 }}>Hand it over, then type the fan’s 4-digit code from their deal screen to finish the deal on the spot. No code? Tap “Handed it over” and they confirm later.</p>
              <div className="list">{runs.map((o: any) => (
                <div key={o.id} className="li" style={{ flexWrap: 'wrap' }}><div style={{ minWidth: 0 }}><div className="t">{o.title}{o.size && o.size !== 'None' ? ` · ${o.size}` : ''}</div><div className="s">For <Who id={o.buyer_id} p={P} /> · <Link href={`/orders/${o.id}`}>deal thread</Link></div></div>
                  <div className="row" style={{ gap: 6 }}>
                    <form action={enterHandoffCode.bind(null, o.id, path)} className="row" style={{ gap: 6 }}>
                      <label className="sr-only" htmlFor={`c-${o.id}`}>Hand-off code</label>
                      <input className="inp code-in" id={`c-${o.id}`} name="code" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" placeholder="0000" required style={{ width: '6em', fontSize: 18 }} />
                      <SubmitButton className="btn ok sm" pendingText="…">Done</SubmitButton>
                    </form>
                    <form action={directHandedOff.bind(null, o.id)}><SubmitButton className="btn ghost sm" pendingText="…">Handed it over</SubmitButton></form>
                  </div></div>))}</div>
            </section>}

            {!!myAsks.length && <section className="panel">
              <h2>Asked of you · {myAsks.length}</h2>
              <div className="list">{myAsks.map((a: any) => (
                <div key={a.id} className="li"><div style={{ minWidth: 0 }}><div className="t">{a.item}{a.size && a.size !== 'None' ? ` · ${a.size}` : ''}{a.max_cents ? ` · up to ${usd(a.max_cents)}` : ''}</div><div className="s"><Who id={a.fan_id} p={P} />{a.note ? ` · “${a.note}”` : ''}</div></div>
                  <div className="row"><form action={answerAsk.bind(null, a.id, true, path)}><SubmitButton className="btn ok sm" pendingText="…">Yes, I’ll grab it</SubmitButton></form><form action={answerAsk.bind(null, a.id, false, path)}><SubmitButton className="btn ghost sm" pendingText="…">Can’t</SubmitButton></form></div></div>))}</div>
            </section>}

            <section className="panel">
              <h2>Wanted at this show · {wants.length}</h2>
              {wants.length ? <div className="list">{wants.map((w: any) => (
                <Link key={w.id} className="li" href={`/wants/${w.id}`}><div style={{ minWidth: 0 }}><div className="t">{w.artist} — {w.item}{w.size && w.size !== 'None' ? ` · ${w.size}` : ''}</div><div className="s">{names[w.owner_id] ?? 'A fan'} · {w.max_cents ? `up to ${usd(w.max_cents)}` : 'open bounty'}</div></div><span className="mono faint">Offer →</span></Link>))}</div>
                : <p className="dim" style={{ margin: 0 }}>Nobody’s posted a want for this show yet.{!can_grab ? ' Tick “I can grab merch” on the show page so fans can ask you.' : ''}</p>}
            </section>

            <PriceBoard showId={id} prices={((prices ?? []) as (Price & { show_id: string })[]).filter((p) => p.show_id === id)} stock={((stock ?? []) as (Stock & { show_id: string })[]).filter((x) => x.show_id === id)} userId={user.id} canAdd returnTo={path} names={names} />

            <section className="panel">
              <h2>Booth photos</h2>
              <form action={addBoothPhotos.bind(null, id)} style={{ display: 'grid', gap: 10 }}>
                <PhotoPicker name="photos" max={6} hint="The merch table or the price board. Fans who couldn’t make it will thank you." />
                <div><SubmitButton className="btn sm" pendingText="Uploading…">Add photos</SubmitButton></div>
              </form>
            </section>
          </div>
        );
      })}
    </div>
  );
}
