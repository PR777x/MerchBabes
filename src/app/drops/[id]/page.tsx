import type { Metadata } from 'next';
import { tablePrice } from '@/lib/catalog';
import { TablePriceNote } from '@/components/TablePrice';
import Link from 'next/link';
import { loginHref } from '@/lib/signInReason';
import { bandHref } from '@/lib/slug';
import { notFound } from 'next/navigation';
import { db, currentUser } from '@/lib/supabase/server';
import { people } from '@/lib/people';
import { paymentsOn } from '@/lib/settings';
import { env } from '@/lib/env';
import { acceptClaim, claimDrop, setClaimStatus, setDropStatus } from '@/app/actions/listings';
import { usd, fmtDate, ago } from '@/lib/format';
import { Banner, Rep, Stamp, Who } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { Thread } from '@/components/Thread';
import { ReportForm } from '@/components/ReportForm';
import { Gallery } from '@/components/Gallery';
import { ShareButton } from '@/components/ShareButton';
import { TrustLine } from '@/components/Trust';
import { trustFor } from '@/lib/trust';
import { FollowButton, followedSet } from '@/components/FollowButton';
import { BetaNote } from '@/components/BetaNote';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
type Claim = { id: string; fan_id: string; size: string; price_cents: number; note: string; status: string; created_at: string };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const { data: d } = await (await db()).from('drops').select('artist,item,price_cents,show_name,city,availability').eq('id', id).maybeSingle();
  if (!d) return { title: 'Not found · MerchBabes' };
  const where = [d.show_name, d.city].filter(Boolean).join(' · ');
  return {
    title: `${d.artist} — ${d.item} · ${usd(d.price_cents)} · MerchBabes`,
    description: `${d.availability === 'in_hand' ? 'In hand' : 'Grabbing at the show'}: ${d.artist} ${d.item} for ${usd(d.price_cents)}${where ? ` · ${where}` : ''}. Claim it on MerchBabes.`,
  };
}

export default async function DropPage({ params, searchParams }: Props) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, currentUser()]);
  const s = await db();
  const { data: d } = await s.from('drops').select('*').eq('id', id).maybeSingle();
  if (!d) notFound();
  const [{ data: claimRows }, { data: left }, { data: orderRows }, pay] = await Promise.all([
    s.from('claims').select('*').eq('drop_id', id).order('created_at'),
    s.rpc('drop_remaining', { p_drop: id }),
    user ? s.from('orders').select('id,status,buyer_id,claim_id,size,item_cents').eq('drop_id', id).order('created_at') : Promise.resolve({ data: [] }),
    paymentsOn(),
  ]);
  const claims = (claimRows ?? []) as Claim[];
  const orders = (orderRows ?? []) as { id: string; status: string; buyer_id: string; claim_id: string; size: string; item_cents: number }[];
  const [p, trust] = await Promise.all([people([d.hero_id, ...claims.map((c) => c.fan_id), ...orders.map((o) => o.buyer_id)]), trustFor([d.hero_id, ...claims.map((c) => c.fan_id)])]);
  const remaining = (left as number | null) ?? 0;
  const mine = user?.id === d.hero_id;
  const myClaim = claims.find((c) => c.fan_id === user?.id && ['pending', 'accepted'].includes(c.status));
  const myOrder = orders.find((o) => o.buyer_id === user?.id && !['cancelled', 'refunded'].includes(o.status));
  const pending = claims.filter((c) => c.status === 'pending').sort((a, b) => (p.rep[b.fan_id]?.fan ?? 0) - (p.rep[a.fan_id]?.fan ?? 0));
  const sizes = (d.sizes as string[]) ?? [];
  const path = `/drops/${id}`;
  const followed = await followedSet(s, user?.id, [d.artist]);
  const { data: matches } = await s.from('wants').select('id,item,max_cents,city,size').eq('status', 'open').ilike('artist', d.artist.trim().replace(/[\\%_]/g, (c: string) => `\\${c}`)).neq('owner_id', d.hero_id).order('created_at', { ascending: false }).limit(6);
  const tp = await tablePrice(s, d.artist, d.item, d.show_id);
  const canPost = !!user && (mine || !!myClaim) && d.status !== 'removed';

  return (
    <div className="wrap page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <Link className="mono faint" href="/?tab=drops" style={{ textDecoration: 'none' }}>← Hero drops</Link>
        <div className="row">{mine && d.status !== 'removed' && <Link className="btn ghost sm" href={`${path}/edit`}>Edit</Link>}<ShareButton url={`${env.siteUrl}${path}`} title={`${d.artist} — ${d.item}`} /></div>
      </div>
      <Banner sp={sp} />
      <div className="sheet">
        <div style={{ display: 'grid', gap: 18 }}>
          <div className="row"><Stamp s={remaining > 0 && d.status === 'available' ? 'available' : d.status === 'closed' ? 'closed' : 'claimed'} /><Stamp s={d.availability} /><span className="mono faint">Listed {ago(d.created_at)} by <Who id={d.hero_id} p={p} /></span><Rep points={p.rep[d.hero_id]?.hero ?? 0} /></div>
          {!mine && <TrustLine t={trust[d.hero_id]} />}
          <h1>{d.artist}</h1>
          <div style={{ fontSize: 20, fontWeight: 600 }}>{d.item}</div>
          <div className="stub"><div><div className="mono">{d.accept_offers ? 'Asking · offers OK' : 'Price'}</div><div className="big">{usd(d.price_cents)}</div></div><div style={{ textAlign: 'right' }}><div className="mono">Left</div><div className="big">{remaining} / {d.qty}</div></div></div>
          <TablePriceNote tp={tp} asking={d.price_cents} kind="drop" />

          <section className="panel">
            {!user ? <p style={{ margin: 0 }}><Link href={loginHref(path, 'claim')} style={{ color: 'var(--ember)' }}>Sign in</Link> to claim this.</p>
            : mine ? <>
                <h3>Claims · {pending.length}</h3>
                {pending.length ? <div className="list">{pending.map((c) => (
                  <div key={c.id} className="li"><div style={{ minWidth: 0, display: 'grid', gap: 3 }}><div style={{ fontWeight: 600 }}><Who id={c.fan_id} p={p} /> <Rep points={p.rep[c.fan_id]?.fan ?? 0} /></div><div className="s">{usd(c.price_cents)}{c.price_cents < d.price_cents ? ' (offer)' : ''}{c.size ? ` · size ${c.size}` : ''}{c.note ? ` · ${c.note}` : ''} · {ago(c.created_at)}</div><TrustLine t={trust[c.fan_id]} role="fan" /></div>
                    <div className="row">
                      <form action={acceptClaim.bind(null, id, c.id)}><SubmitButton className="btn sm" pendingText="Reserving…">Accept</SubmitButton></form>
                      <form action={setClaimStatus.bind(null, id, c.id, 'declined')}><SubmitButton className="btn ghost sm" pendingText="…">Decline</SubmitButton></form>
                    </div></div>))}</div>
                  : <p className="dim" style={{ margin: 0 }}>No pending claims. Share the drop to reach more fans.</p>}
                {!!orders.length && <><h3>Deals</h3><div className="list">{orders.map((o) => (
                  <Link key={o.id} className="li" href={`/orders/${o.id}`}><div><div style={{ fontWeight: 600 }}>{p.names[o.buyer_id]}</div><div className="s">{usd(o.item_cents)}{o.size ? ` · ${o.size}` : ''}</div></div><Stamp s={o.status} /></Link>))}</div></>}
                {!pay && <BetaNote />}
                <form action={setDropStatus.bind(null, id, d.status === 'closed' ? 'available' : 'closed', path)}>
                  <SubmitButton className={d.status === 'closed' ? 'btn ghost sm' : 'btn danger sm'}>{d.status === 'closed' ? 'Reopen drop' : 'Close drop'}</SubmitButton>
                </form>
              </>
            : myOrder ? <p style={{ margin: 0 }}>Reserved for you. <Link href={`/orders/${myOrder.id}`} style={{ color: 'var(--ember)' }}>Open the order →</Link></p>
            : myClaim ? <>
                <h3>Your claim is in</h3><p className="dim" style={{ margin: 0 }}>{usd(myClaim.price_cents)}{myClaim.size ? ` · size ${myClaim.size}` : ''}. The hero will accept or decline.</p>
                <form action={setClaimStatus.bind(null, id, myClaim.id, 'withdrawn')}><SubmitButton className="btn danger sm">Withdraw claim</SubmitButton></form>
              </>
            : d.status !== 'available' || remaining < 1 ? <p className="dim" style={{ margin: 0 }}>{d.status === 'closed' ? 'This drop is closed.' : 'Every unit is reserved. If a deal falls through, a spot opens up.'}</p>
            : <form action={claimDrop.bind(null, id)} style={{ display: 'grid', gap: 12 }}>
                <h3>{d.accept_offers ? 'Claim it or make an offer' : `Claim at ${usd(d.price_cents)}`}</h3>
                <div className="two">
                  {sizes.length > 0 && <label className="f"><span>Size</span><select className="inp" id="size" name="size">{sizes.map((z) => <option key={z}>{z}</option>)}</select></label>}
                  {d.accept_offers && <label className="f"><span>Your price, $</span><input className="inp" id="price" name="price" inputMode="decimal" required defaultValue={(d.price_cents / 100).toString()} /></label>}
                </div>
                <label className="f"><span>Note to the hero</span><input className="inp" id="note" name="note" maxLength={200} /></label>
                <p className="faint" style={{ margin: 0, fontSize: 13 }}>{pay ? 'If accepted, you pay this price plus shipping and the trust fee. The money is held until it arrives.' : 'If accepted, you’ll sort out payment and handoff with the hero in the thread.'}</p>
                <div><SubmitButton pendingText="Sending…">Send claim</SubmitButton></div>
              </form>}
          </section>

          <Gallery urls={(d.photo_urls as string[]) ?? []} alt={`${d.artist} ${d.item}`} />
          <div className="kv">
            <div><span>Sizes</span><b>{sizes.join(', ') || 'One size'}</b></div><div><span>Show</span><b>{d.show_id ? <Link href={`/shows/${d.show_id}`} style={{ color: 'var(--ember)' }}>{d.show_name || 'See the show'} →</Link> : d.show_name || '—'}</b></div>
            <div><span>Date</span><b>{fmtDate(d.show_date) || '—'}</b></div><div><span>City</span><b>{d.city || '—'}</b></div>
            {d.notes && <div className="wide"><span>Proof and notes</span><b style={{ whiteSpace: 'pre-wrap' }}>{d.notes}</b></div>}
          </div>
          {!!matches?.length && d.status === 'available' && <section style={{ display: 'grid', gap: 8 }}><h3>Fans who want {d.artist} merch · {matches.length}</h3>
            <div className="list">{matches.map((m: any) => <Link key={m.id} className="li" href={`/wants/${m.id}`}><div><div className="t">{m.item}</div><div className="s">{m.max_cents ? `up to ${usd(m.max_cents)}` : 'any price'}{m.size && m.size !== 'None' ? ` · ${m.size}` : ''}{m.city ? ` · ${m.city}` : ''}</div></div><span className="mono faint">Offer →</span></Link>)}</div></section>}
          <Link className="mono" href={bandHref(d.artist)} style={{ color: 'var(--ember)' }}>More {d.artist} merch →</Link>
          <FollowButton artist={d.artist} following={followed.has(d.artist.toLowerCase())} returnTo={path} signedIn={!!user} />
          {user && !mine && <ReportForm kind="drop" id={id} returnTo={path} />}
        </div>
        <Thread kind="drop" id={id} userId={user?.id ?? null} returnTo={path} names={p.names} handles={p.handles} canPost={canPost} closedNote="Claim this drop to join the thread." />
      </div>
    </div>
  );
}
