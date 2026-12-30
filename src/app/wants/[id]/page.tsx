import type { Metadata } from 'next';
import { tablePrice } from '@/lib/catalog';
import { TablePriceNote } from '@/components/TablePrice';
import { heroesAt } from '@/lib/going';
import Link from 'next/link';
import { bandHref } from '@/lib/slug';
import { notFound } from 'next/navigation';
import { db, currentUser } from '@/lib/supabase/server';
import { people } from '@/lib/people';
import { paymentsOn } from '@/lib/settings';
import { env } from '@/lib/env';
import { acceptOffer, makeOffer, rolloverWant, setOfferStatus, setWantStatus } from '@/app/actions/listings';
import { usd, fmtDate, ago } from '@/lib/format';
import { Banner, Rep, Stamp, Who } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { Thread } from '@/components/Thread';
import { ReportForm } from '@/components/ReportForm';
import { Gallery } from '@/components/Gallery';
import { ShareButton } from '@/components/ShareButton';
import { FollowButton, followedSet } from '@/components/FollowButton';
import { BetaNote } from '@/components/BetaNote';
import { TrustLine } from '@/components/Trust';
import { trustFor } from '@/lib/trust';
import { loginHref } from '@/lib/signInReason';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
type Offer = { id: string; hero_id: string; price_cents: number; note: string; status: string; created_at: string };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const { data: w } = await (await db()).from('wants').select('artist,item,max_cents,show_name,city,status').eq('id', id).maybeSingle();
  if (!w) return { title: 'Not found · MerchBabes' };
  const where = [w.show_name, w.city].filter(Boolean).join(' · ');
  return {
    title: `${w.artist} — ${w.item} · MerchBabes`,
    description: `Wanted: ${w.artist} ${w.item}${w.max_cents ? `, up to ${usd(w.max_cents)}` : ''}${where ? ` · ${where}` : ''}. ${w.status === 'open' ? 'Going to the show? Offer to grab it.' : w.status === 'fulfilled' ? 'A hero already got it to the fan.' : 'No longer looking.'}`,
  };
}

export default async function WantPage({ params, searchParams }: Props) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, currentUser()]);
  const s = await db();
  const { data: w } = await s.from('wants').select('*').eq('id', id).maybeSingle();
  if (!w) notFound();
  const [{ data: offerRows }, pay] = await Promise.all([s.from('offers').select('*').eq('want_id', id).order('created_at'), paymentsOn()]);
  const offers = (offerRows ?? []) as Offer[];
  const { data: order } = user ? await s.from('orders').select('id,status').eq('want_id', id).not('status', 'in', '(cancelled,refunded)').maybeSingle() : { data: null };
  const [p, trust] = await Promise.all([people([w.owner_id, ...offers.map((o) => o.hero_id)]), trustFor([w.owner_id, ...offers.map((o) => o.hero_id)])]);
  const { data: me } = user && pay ? await s.from('profiles').select('payouts_ready').eq('id', user.id).single() : { data: null };

  const mine = user?.id === w.owner_id;
  const myOffer = offers.find((o) => o.hero_id === user?.id && ['pending', 'accepted'].includes(o.status));
  const pending = offers.filter((o) => o.status === 'pending').sort((a, b) => (p.rep[b.hero_id]?.hero ?? 0) - (p.rep[a.hero_id]?.hero ?? 0));
  const path = `/wants/${id}`;
  const followed = await followedSet(s, user?.id, [w.artist]);
  const [{ data: matches }, grabbers] = await Promise.all([
    s.from('drops').select('id,item,price_cents,qty,city,hero_id').eq('status', 'available').ilike('artist', w.artist.trim().replace(/[\\%_]/g, (c: string) => `\\${c}`)).neq('hero_id', w.owner_id).order('created_at', { ascending: false }).limit(6),
    user && w.show_id ? heroesAt(s, w.show_id).then((h) => h.filter((x) => x.user_id !== w.owner_id).length) : Promise.resolve(0),
  ]);
  const tp = await tablePrice(s, w.artist, w.item, w.show_id);
  const canPost = !!user && (mine || !!myOffer) && !['fulfilled', 'cancelled', 'removed'].includes(w.status);
  const canOffer = !pay || !!me?.payouts_ready;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const showPassed = !!w.show_date && w.show_date < today && ['open', 'cancelled'].includes(w.status);

  // What anyone but the owner sees once a want is no longer open: nothing left to offer on, and somewhere to go next.
  const closed = <>
    <p style={{ margin: 0 }}>{w.status === 'fulfilled' ? <><b>This want is fulfilled.</b> A hero got it to the fan.</> : w.status === 'claimed' ? 'A hero is already grabbing this one.' : `This want was ${w.status}.`}</p>
    <p className="dim" style={{ margin: 0 }}>{w.show_id ? <><Link href={`/shows/${w.show_id}`} style={{ color: 'var(--ember)' }}>See the show</Link> or <Link href={bandHref(w.artist)} style={{ color: 'var(--ember)' }}>more {w.artist} merch</Link>.</> : <>See <Link href={bandHref(w.artist)} style={{ color: 'var(--ember)' }}>more {w.artist} merch</Link>.</>}</p>
  </>;

  return (
    <div className="wrap page">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <Link className="mono faint" href="/" style={{ textDecoration: 'none' }}>← The Board</Link>
        <div className="row">{mine && ['open', 'cancelled'].includes(w.status) && <Link className="btn ghost sm" href={`${path}/edit`}>Edit</Link>}<ShareButton url={`${env.siteUrl}${path}`} title={`${w.artist} — ${w.item}`} /></div>
      </div>
      <Banner sp={sp} />
      <div className="sheet">
        <div style={{ display: 'grid', gap: 18 }}>
          <div className="row"><Stamp s={w.status} /><span className="mono faint">Posted {ago(w.created_at)} by <Who id={w.owner_id} p={p} /></span><Rep points={(p.rep[w.owner_id]?.hero ?? 0) + (p.rep[w.owner_id]?.fan ?? 0)} /></div>
          {!mine && <TrustLine t={trust[w.owner_id]} role="fan" />}
          <h1>{w.artist}</h1>
          <div style={{ fontSize: 20, fontWeight: 600 }}>{w.item}</div>
          <div className="stub"><div><div className="mono">Max to the hero</div><div className="big">{w.max_cents ? usd(w.max_cents) : 'Open'}</div></div><div style={{ textAlign: 'right' }}><div className="mono">Size</div><div className="big">{w.size}</div></div></div>
          <TablePriceNote tp={tp} asking={w.max_cents} kind="want" />

          {mine && showPassed && <section className="panel rollover">
            <h3>That show has passed. Keep looking?</h3>
            <p className="dim" style={{ margin: 0 }}>Got it already? Close the want. Otherwise move it so heroes at other dates can grab it for you.</p>
            <div className="row">
              <form action={rolloverWant.bind(null, id, 'next')}><SubmitButton className="btn sm" pendingText="Finding…">Move to the next date near me</SubmitButton></form>
              <form action={rolloverWant.bind(null, id, 'any')}><SubmitButton className="btn ghost sm" pendingText="…">Any show on this tour</SubmitButton></form>
              {w.status === 'open' && <form action={setWantStatus.bind(null, id, 'cancelled', path)}><SubmitButton className="btn ghost sm" pendingText="…">I got it, close it</SubmitButton></form>}
            </div>
          </section>}

          <section className="panel">
            {!user ? (w.status === 'open'
              ? <p style={{ margin: 0 }}><Link href={loginHref(path, 'offer')} style={{ color: 'var(--ember)' }}>Sign in</Link> to offer to grab this.</p>
              : closed)
            : mine ? (
              w.status === 'open' ? <>
                <h3>Offers from heroes · {pending.length}</h3>
                {pending.length ? <div className="list">{pending.map((o) => (
                  <div key={o.id} className="li"><div><div style={{ fontWeight: 600 }}><Who id={o.hero_id} p={p} /> <Rep points={p.rep[o.hero_id]?.hero ?? 0} /></div><div className="s">{usd(o.price_cents)}{o.note ? ` · ${o.note}` : ''} · {ago(o.created_at)}</div></div>
                    <div className="row">
                      <form action={acceptOffer.bind(null, id, o.id)}><SubmitButton className="btn sm" pendingText="Locking in…">Accept</SubmitButton></form>
                      <form action={setOfferStatus.bind(null, id, o.id, 'declined')}><SubmitButton className="btn ghost sm" pendingText="…">Decline</SubmitButton></form>
                    </div></div>))}</div>
                  : <p className="dim" style={{ margin: 0 }}>No offers yet. Share this want with friends heading to the show.</p>}
                {!pay && <BetaNote />}
                <form action={setWantStatus.bind(null, id, 'cancelled', path)}><SubmitButton className="btn danger sm" pendingText="…">Cancel want</SubmitButton></form>
              </>
              : w.status === 'cancelled' ? <form action={setWantStatus.bind(null, id, 'open', path)} className="row"><span className="dim">You cancelled this want.</span><SubmitButton className="btn ghost sm">Reopen</SubmitButton></form>
              : order ? <p style={{ margin: 0 }}>Hero locked in. <Link href={`/orders/${order.id}`} style={{ color: 'var(--ember)' }}>Open the order →</Link></p>
              : <p className="dim" style={{ margin: 0 }}>This want is {w.status}.</p>
            ) : myOffer ? (
              myOffer.status === 'accepted' && order ? <p style={{ margin: 0 }}>Your offer was accepted. <Link href={`/orders/${order.id}`} style={{ color: 'var(--ember)' }}>Open the order →</Link></p>
              : <><h3>Your offer is in</h3><p className="dim" style={{ margin: 0 }}>{usd(myOffer.price_cents)}{myOffer.note ? ` · ${myOffer.note}` : ''}. The fan will accept or decline.</p>
                <form action={setOfferStatus.bind(null, id, myOffer.id, 'withdrawn')}><SubmitButton className="btn danger sm">Withdraw offer</SubmitButton></form></>
            ) : w.status !== 'open' ? closed
            : !canOffer ? <p style={{ margin: 0 }}>Going to this show? <Link href="/me/settings#payouts" style={{ color: 'var(--ember)' }}>Set up payouts</Link> first so you can get paid, then offer to grab it.</p>
            : <form action={makeOffer.bind(null, id)} style={{ display: 'grid', gap: 12 }}>
                <h3>Be the hero</h3>
                <p className="dim" style={{ margin: 0 }}>{pay ? 'Your price covers the item and your time. Shipping is paid by the fan and the label is bought for you.' : 'Your price covers the item, your time and getting it to the fan. You’ll sort out payment and handoff with the fan in the thread.'}</p>
                <div className="two">
                  <label className="f"><span>Your price, $</span><input className="inp" id="price" name="price" inputMode="decimal" required defaultValue={w.max_cents ? (w.max_cents / 100).toString() : ''} /></label>
                  <label className="f"><span>Note to the fan</span><input className="inp" id="note" name="note" maxLength={200} placeholder="GA, booth opens at doors" /></label>
                </div>
                <div><SubmitButton pendingText="Sending…">Offer to grab</SubmitButton></div>
              </form>}
          </section>

          {w.photo_url && <Gallery urls={[w.photo_url]} alt={`${w.artist} ${w.item}`} />}
          <div className="kv">
            <div><span>Show</span><b>{w.show_id ? <Link href={`/shows/${w.show_id}`} style={{ color: 'var(--ember)' }}>{w.show_name || 'See the show'} →</Link> : w.show_name || '—'}</b></div><div><span>Date</span><b>{fmtDate(w.show_date) || '—'}</b></div>
            <div><span>Venue</span><b>{w.venue || '—'}</b></div><div><span>City</span><b>{w.city || '—'}</b></div>
            {w.notes && <div className="wide"><span>Notes</span><b style={{ whiteSpace: 'pre-wrap' }}>{w.notes}</b></div>}
          </div>
          {!!grabbers && w.status === 'open' && <div className="notice" style={{ margin: 0 }}><b>{grabbers} hero{grabbers === 1 ? '' : 'es'} going to this show can grab merch</b> and {grabbers === 1 ? 'was' : 'were'} alerted. <Link href={`/shows/${w.show_id}`} style={{ color: 'var(--ember)' }}>See the show →</Link></div>}
          {!!matches?.length && w.status === 'open' && <section style={{ display: 'grid', gap: 8 }}><h3>Drops that might match · {matches.length}</h3>
            <div className="list">{matches.map((m: any) => <Link key={m.id} className="li" href={`/drops/${m.id}`}><div><div className="t">{m.item}</div><div className="s">{usd(m.price_cents)} · qty {m.qty}{m.city ? ` · ${m.city}` : ''}</div></div><span className="mono faint">Claim →</span></Link>)}</div></section>}
          <Link className="mono" href={bandHref(w.artist)} style={{ color: 'var(--ember)' }}>More {w.artist} merch →</Link>
          <FollowButton artist={w.artist} following={followed.has(w.artist.toLowerCase())} returnTo={path} signedIn={!!user} />
          {user && !mine && <ReportForm kind="want" id={id} returnTo={path} />}
        </div>
        <Thread kind="want" id={id} userId={user?.id ?? null} returnTo={path} names={p.names} handles={p.handles} canPost={canPost} closedNote={w.status === 'open' ? 'Offer to grab this want to join the thread.' : 'Only the fan and the hero on this want can see the thread.'} />
      </div>
    </div>
  );
}
