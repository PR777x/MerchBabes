import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db, currentUser } from '@/lib/supabase/server';
import { people } from '@/lib/people';
import { acceptOffer, makeOffer, setOfferStatus, setWantStatus } from '@/app/actions/listings';
import { usd, fmtDate, ago } from '@/lib/format';
import { Banner, Rep, Stamp } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { Thread } from '@/components/Thread';
import { ReportForm } from '@/components/ReportForm';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function WantPage({ params, searchParams }: Props) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, currentUser()]);
  const s = await db();
  const { data: w } = await s.from('wants').select('*').eq('id', id).maybeSingle();
  if (!w) notFound();
  const { data: offerRows } = await s.from('offers').select('*').eq('want_id', id).order('created_at');
  const offers = (offerRows ?? []) as { id: string; hero_id: string; price_cents: number; note: string; status: string; created_at: string }[];
  const { data: order } = user ? await s.from('orders').select('id,status').eq('want_id', id).not('status', 'in', '(cancelled,refunded)').maybeSingle() : { data: null };
  const { names, rep } = await people([w.owner_id, ...offers.map((o) => o.hero_id)]);
  const { data: me } = user ? await s.from('profiles').select('payouts_ready').eq('id', user.id).single() : { data: null };

  const mine = user?.id === w.owner_id;
  const myOffer = offers.find((o) => o.hero_id === user?.id && ['pending', 'accepted'].includes(o.status));
  const pending = offers.filter((o) => o.status === 'pending').sort((a, b) => (rep[b.hero_id]?.hero ?? 0) - (rep[a.hero_id]?.hero ?? 0));
  const path = `/wants/${id}`;
  const canPost = !!user && (mine || !!myOffer) && !['fulfilled', 'cancelled', 'removed'].includes(w.status);

  return (
    <div className="wrap page">
      <Link className="mono faint" href="/" style={{ textDecoration: 'none' }}>← The Board</Link>
      <Banner sp={sp} />
      <div className="sheet">
        <div style={{ display: 'grid', gap: 18 }}>
          <div className="row"><Stamp s={w.status} /><span className="mono faint">Posted {ago(w.created_at)} by {names[w.owner_id]}</span><Rep points={(rep[w.owner_id]?.hero ?? 0) + (rep[w.owner_id]?.fan ?? 0)} /></div>
          <h1>{w.artist}</h1>
          <div style={{ fontSize: 20, fontWeight: 600 }}>{w.item}</div>
          <div className="stub"><div><div className="mono">Max to the hero</div><div className="big">{w.max_cents ? usd(w.max_cents) : 'Open'}</div></div><div style={{ textAlign: 'right' }}><div className="mono">Size</div><div className="big">{w.size}</div></div></div>
          <section className="panel">
            {!user ? <p style={{ margin: 0 }}><Link href={`/login?next=${path}`} style={{ color: 'var(--ember)' }}>Sign in</Link> to offer to grab this.</p>
            : mine ? (
              w.status === 'open' ? <>
                <h3>Offers from heroes · {pending.length}</h3>
                {pending.length ? <div className="list">{pending.map((o) => (
                  <div key={o.id} className="li"><div><div style={{ fontWeight: 600 }}>{names[o.hero_id]} <Rep points={rep[o.hero_id]?.hero ?? 0} /></div><div className="s">{usd(o.price_cents)}{o.note ? ` · ${o.note}` : ''}</div></div>
                    <div className="row">
                      <form action={acceptOffer.bind(null, id, o.id)}><SubmitButton className="btn sm" pendingText="Locking in…">Accept</SubmitButton></form>
                      <form action={setOfferStatus.bind(null, id, o.id, 'declined')}><SubmitButton className="btn ghost sm" pendingText="…">Decline</SubmitButton></form>
                    </div></div>))}</div>
                  : <p className="dim" style={{ margin: 0 }}>No offers yet. Heroes going to this show will see it on the board.</p>}
                <form action={setWantStatus.bind(null, id, 'cancelled')}><SubmitButton className="btn danger sm" pendingText="…">Cancel want</SubmitButton></form>
              </>
              : w.status === 'cancelled' ? <form action={setWantStatus.bind(null, id, 'open')} className="row"><span className="dim">You cancelled this want.</span><SubmitButton className="btn ghost sm">Reopen</SubmitButton></form>
              : order ? <p style={{ margin: 0 }}>Hero locked in. <Link href={`/orders/${order.id}`} style={{ color: 'var(--ember)' }}>Open the order →</Link></p>
              : <p className="dim" style={{ margin: 0 }}>This want is {w.status}.</p>
            ) : myOffer ? (
              myOffer.status === 'accepted' && order ? <p style={{ margin: 0 }}>Your offer was accepted. <Link href={`/orders/${order.id}`} style={{ color: 'var(--ember)' }}>Open the order →</Link></p>
              : <><h3>Your offer is in</h3><p className="dim" style={{ margin: 0 }}>{usd(myOffer.price_cents)}{myOffer.note ? ` · ${myOffer.note}` : ''}. The fan will accept or decline.</p>
                <form action={setOfferStatus.bind(null, id, myOffer.id, 'withdrawn')}><SubmitButton className="btn danger sm">Withdraw offer</SubmitButton></form></>
            ) : w.status !== 'open' ? <p className="dim" style={{ margin: 0 }}>{w.status === 'claimed' ? 'Another hero is grabbing this one.' : `This want is ${w.status}.`}</p>
            : !me?.payouts_ready ? <p style={{ margin: 0 }}>Going to this show? <Link href="/me" style={{ color: 'var(--ember)' }}>Set up payouts</Link> first so you can get paid, then offer to grab it.</p>
            : <form action={makeOffer.bind(null, id)} style={{ display: 'grid', gap: 12 }}>
                <h3>Be the hero</h3>
                <p className="dim" style={{ margin: 0 }}>Your price covers the item and your time. Shipping is paid by the fan and the label is bought for you.</p>
                <div className="two">
                  <label className="f"><span>Your price, $</span><input className="inp" id="price" name="price" inputMode="decimal" required defaultValue={w.max_cents ? (w.max_cents / 100).toString() : ''} /></label>
                  <label className="f"><span>Note to the fan</span><input className="inp" id="note" name="note" maxLength={200} placeholder="GA, booth opens at doors" /></label>
                </div>
                <div><SubmitButton pendingText="Sending…">Offer to grab</SubmitButton></div>
              </form>}
          </section>
          {w.photo_url && <div className="photo"><img alt={`Reference for ${w.item}`} src={w.photo_url} /></div>}
          <div className="kv">
            <div><span>Show</span><b>{w.show_name || '—'}</b></div><div><span>Date</span><b>{fmtDate(w.show_date) || '—'}</b></div>
            <div><span>Venue</span><b>{w.venue || '—'}</b></div><div><span>City</span><b>{w.city || '—'}</b></div>
            {w.notes && <div className="wide"><span>Notes</span><b style={{ whiteSpace: 'pre-wrap' }}>{w.notes}</b></div>}
          </div>

          {user && !mine && <ReportForm kind="want" id={id} returnTo={path} />}
        </div>
        <Thread kind="want" id={id} userId={user?.id ?? null} returnTo={path} names={names} canPost={canPost} closedNote="Offer to grab this want to join the thread." />
      </div>
    </div>
  );
}
