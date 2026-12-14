import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db, requireUser } from '@/lib/supabase/server';
import { people } from '@/lib/people';
import { backOut, buyLabel, confirmDelivery, directCancel, directConfirm, directHandedOff, reportProblem, saveShipFrom, saveShipTo, startCheckout } from '@/app/actions/orders';
import { PARCELS } from '@/lib/shippo';
import { usd, fmtWhen } from '@/lib/format';
import { AddressFields, Banner, Rep, Stamp } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { Thread } from '@/components/Thread';
import { DealReviews, type Review } from '@/components/Reviews';
import type { Order } from '@/lib/types';
import { answerPhotoCheck, blockUser, enterHandoffCode, postPhotoCheck } from '@/app/actions/deals';
import { PhotoPicker } from '@/components/PhotoPicker';
import { TrustLine } from '@/components/Trust';
import { FollowPerson } from '@/components/FollowPerson';
import { trustFor } from '@/lib/trust';

type Check = { id: string; photo_url: string; note: string; status: 'pending' | 'approved' | 'rejected'; answer_note: string; created_at: string };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const STEPS = ['Payment', 'Label', 'In transit', 'Delivered', 'Complete'];
const stepOf: Record<string, number> = { awaiting_payment: 0, paid: 1, label_created: 2, shipped: 3, delivered: 4, releasing: 4, released: 5 };
const DIRECT_STEPS = ['Agree on payment', 'Handoff', 'Confirmed'];
const directStepOf: Record<string, number> = { awaiting_handoff: 0, handed_off: 1, released: 3 };

export default async function OrderPage({ params, searchParams }: Props) {
  const { id } = await params;
  const user = await requireUser(`/orders/${id}`);
  const sp = await searchParams;
  const s = await db();
  const { data } = await s.from('orders').select('*').eq('id', id).maybeSingle();
  if (!data) notFound();
  const o = data as Order;
  const isBuyer = o.buyer_id === user.id, isSeller = o.seller_id === user.id;
  const [{ names, rep }, { data: settings }, { data: shipFrom }, { data: events }] = await Promise.all([
    people([o.buyer_id, o.seller_id]),
    s.from('app_settings').select('key,value'),
    isSeller ? s.from('ship_from').select('*').eq('owner_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
    s.from('order_events').select('type,created_at').eq('order_id', id).order('created_at'),
  ]);
  const other = isBuyer ? o.seller_id : o.buyer_id;
  const live = o.mode === 'direct' && ['awaiting_handoff', 'handed_off'].includes(o.status);
  const [trust, codeRes, { data: checkRows }, { data: blockRow }, { data: followRow }] = await Promise.all([
    trustFor([other]),
    isBuyer && live ? s.rpc('my_handoff_code', { p_order: id }) : Promise.resolve({ data: null }),
    o.mode === 'direct' ? s.from('photo_checks').select('id,photo_url,note,status,answer_note,created_at').eq('order_id', id).order('created_at', { ascending: false }).limit(20) : Promise.resolve({ data: null }),
    s.from('blocks').select('blocked').eq('blocker', user.id).eq('blocked', other).maybeSingle(),
    s.from('user_follows').select('followee').eq('follower', user.id).eq('followee', other).maybeSingle(),
  ]);
  const code = (codeRes as { data: string | null }).data;
  const checks = (checkRows ?? []) as Check[];
  const { data: revs } = o.status === 'released' && (isBuyer || isSeller) ? await s.from('reviews').select('id,reviewer_id,subject_id,rating,body,created_at').eq('order_id', id) : { data: null };
  const cfg = Object.fromEntries(((settings ?? []) as { key: string; value: number }[]).map((r) => [r.key, r.value]));
  const direct = o.mode === 'direct';
  const step = direct ? -1 : stepOf[o.status] ?? -1;
  const dstep = direct ? directStepOf[o.status] ?? -1 : -1;
  const path = `/orders/${id}`;
  const autoRelease = o.delivered_at ? new Date(new Date(o.delivered_at).getTime() + (cfg.auto_release_days ?? 3) * 86400e3).toISOString() : null;
  const shipBy = o.paid_at ? new Date(new Date(o.paid_at).getTime() + (cfg.ship_window_days ?? 7) * 86400e3).toISOString() : null;
  const open = !['released', 'refunded', 'cancelled'].includes(o.status);

  const report = (
    <details><summary className="mono dim" style={{ cursor: 'pointer' }}>Report a problem</summary>
      <form action={reportProblem.bind(null, id)} style={{ display: 'grid', gap: 10, marginTop: 10 }}>
        <label className="sr-only" htmlFor="reason">What went wrong</label>
        <textarea className="inp" id="reason" name="reason" maxLength={600} required placeholder={direct ? 'Paid but nothing arrived, stopped replying, wrong item…' : 'Wrong size, damaged, never arrived…'} />
        <div><SubmitButton className="btn danger sm" pendingText="Reporting…">{direct ? 'Report to the board admin' : 'Freeze payment and report'}</SubmitButton></div>
      </form>
      {!blockRow && <form action={blockUser.bind(null, other, path)} style={{ marginTop: 10 }}><SubmitButton className="btn ghost sm" pendingText="…">Block {names[other] ?? 'this person'}</SubmitButton></form>}</details>
  );

  return (
    <div className="wrap page">
      <Link className="mono faint" href="/orders" style={{ textDecoration: 'none' }}>← Deals</Link>
      <Banner sp={sp} />
      <div className="sheet">
        <div style={{ display: 'grid', gap: 18 }}>
          <div className="row"><Stamp s={o.status} /><span className="mono faint">{isBuyer ? `You’re buying from ${names[o.seller_id]}` : `You’re selling to ${names[o.buyer_id]}`}</span>{direct && <span className="st planned">Beta · direct</span>}<Rep points={isBuyer ? rep[o.seller_id]?.hero ?? 0 : rep[o.buyer_id]?.fan ?? 0} /></div>
          {(isBuyer || isSeller) && <div className="row" style={{ gap: 10 }}><TrustLine t={trust[other]} role={isBuyer ? 'hero' : 'fan'} />
            {!blockRow && <span style={{ marginLeft: 'auto' }}><FollowPerson id={other} following={!!followRow} returnTo={path} signedIn /></span>}</div>}
          <h1 style={{ fontSize: 'clamp(36px,6vw,64px)' }}>{o.title}</h1>
          {step >= 0 && <div className="stepbar" aria-hidden="true"><span className="mono dim">{o.status === 'released' ? 'Complete' : `Step ${Math.min(step + 1, 5)} of 5 · ${STEPS[Math.min(step, 4)]}`}</span><div className="bar"><i style={{ width: `${Math.min(100, (o.status === 'released' ? 5 : step) * 20 + 10)}%` }} /></div></div>}
          {dstep >= 0 && <>
            <div className="stepbar" aria-hidden="true"><span className="mono dim">{o.status === 'released' ? 'Complete' : `Step ${dstep + 1} of 3 · ${DIRECT_STEPS[dstep]}`}</span><div className="bar"><i style={{ width: `${o.status === 'released' ? 100 : dstep * 33 + 15}%` }} /></div></div>
            <ol className="steps">{DIRECT_STEPS.map((t, i) => <li key={t} className={i < dstep ? 'done' : i === dstep ? 'now' : ''}>{i < dstep ? '✓ ' : ''}{t}</li>)}</ol>
          </>}
          {step >= 0 && <ol className="steps">{STEPS.map((t, i) => <li key={t} className={i < step || o.status === 'released' ? 'done' : i === step ? 'now' : ''}>{i < step || o.status === 'released' ? '✓ ' : ''}{t}</li>)}</ol>}

          {direct ? <section className="panel">
            <table className="receipt"><tbody>
              <tr><td>Item{o.size && o.size !== 'None' ? ` · ${o.size}` : ''}</td><td>{usd(o.item_cents)}</td></tr>
              <tr className="total"><td>{isBuyer ? 'Agreed price' : 'You receive'}</td><td>{usd(o.item_cents)}</td></tr>
            </tbody></table>
            <p className="faint" style={{ margin: 0, fontSize: 13 }}>Beta: paid directly between you two. MerchBabes adds no fees and doesn’t hold the money yet.</p>
          </section> : <section className="panel">
            <table className="receipt"><tbody>
              <tr><td>Item{o.size && o.size !== 'None' ? ` · ${o.size}` : ''}</td><td>{usd(o.item_cents)}</td></tr>
              {isBuyer ? <>
                <tr><td>Shipping · tracked</td><td>{usd(o.shipping_cents)}</td></tr>
                <tr><td>Trust fee</td><td>{usd(o.fee_cents)}</td></tr>
                <tr className="total"><td>Total</td><td>{usd(o.total_cents)}</td></tr>
              </> : <tr className="total"><td>You receive</td><td>{usd(o.item_cents)}</td></tr>}
            </tbody></table>
          </section>}

          {/* ----- paying safely (beta: money goes person to person, so lead with in-person) ----- */}
          {live && isBuyer && o.status === 'awaiting_handoff' && <section className="panel" id="pay-safely">
            <h3>Paying safely</h3>
            {!trust[other]?.deals && <div className="notice warn" style={{ margin: 0 }}><b>{names[o.seller_id] ?? 'This hero'} hasn’t finished a deal on MerchBabes yet.</b> That’s fine for a hand-off at the show. If they’re shipping it, pay only with buyer protection, and check their profile and reviews first.</div>}
            <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
              <li><b>Safest: meet at the show.</b> Pay when the merch is in your hands, then show your hand-off code. The merch line or the venue lobby is fine.</li>
              <li><b>Shipping?</b> Pay with PayPal Goods &amp; Services or a credit card, so you can get your money back if it never arrives. Ask for the tracking number.</li>
              <li><b>Never</b> pay with Friends &amp; Family, Venmo, Zelle, Cash App, gift cards, crypto or a wire to someone you haven’t met. Those can’t be reversed.</li>
            </ol>
          </section>}

          {/* ----- hand-off code ----- */}
          {live && isBuyer && code && <section className="panel handoff" id="code">
            <span className="mono faint">Your hand-off code</span>
            <div className="code" aria-label={`Hand-off code ${code.split('').join(' ')}`}>{code}</div>
            <p className="dim" style={{ margin: 0 }}>Show this to your hero only once the merch is in your hands. They type it in and the deal completes for both of you. Don’t share it in the thread or before you have the item.</p>
          </section>}
          {live && isSeller && <section className="panel handoff" id="code">
            <h3>Handing it over in person?</h3>
            <p className="dim" style={{ margin: 0 }}>Give the fan the merch, then ask for the 4-digit code on their deal screen. Entering it completes the deal for both of you, no waiting on them to confirm.</p>
            <form action={enterHandoffCode.bind(null, id, path)} className="row" style={{ gap: 8 }}>
              <label className="sr-only" htmlFor="code-in">Hand-off code</label>
              <input className="inp code-in" id="code-in" name="code" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" placeholder="0000" required />
              <SubmitButton className="btn ok" pendingText="Checking…">Complete with code</SubmitButton>
            </form>
          </section>}

          {/* ----- photo check ----- */}
          {direct && (checks.length > 0 || (isSeller && o.status === 'awaiting_handoff')) && <section className="panel" id="photo-checks">
            <h3>Photo check{checks.length ? ` · ${checks.length}` : ''}</h3>
            {isSeller && o.status === 'awaiting_handoff' && <p className="dim" style={{ margin: 0 }}>At the table? Snap the item and its size tag before you pay. The fan approves it, or tells you it’s the wrong one.</p>}
            {checks.map((c) => (
              <div key={c.id} className="pcheck">
                <a href={c.photo_url} target="_blank" rel="noopener"><img src={c.photo_url} alt="The item at the merch table" loading="lazy" /></a>
                <div style={{ minWidth: 0, display: 'grid', gap: 6 }}>
                  <div className="row" style={{ gap: 8 }}><span className={`st ${c.status === 'approved' ? 'released' : c.status === 'rejected' ? 'cancelled' : 'pending'}`}>{c.status === 'approved' ? 'Approved' : c.status === 'rejected' ? 'Not that one' : 'Waiting on the fan'}</span><span className="mono faint">{fmtWhen(c.created_at)}</span></div>
                  {c.note && <div>{c.note}</div>}
                  {c.answer_note && <div className="dim">Fan: “{c.answer_note}”</div>}
                  {isBuyer && c.status === 'pending' && <form className="pcheck-answer" action={answerPhotoCheck.bind(null, id, c.id, true)}>
                    <label className="sr-only" htmlFor={`an-${c.id}`}>Note to your hero</label>
                    <input className="inp" id={`an-${c.id}`} name="note" maxLength={200} placeholder="Note (optional): the black one, not the grey" />
                    <div className="row" style={{ gap: 8 }}>
                      <SubmitButton className="btn ok sm" pendingText="…">Yes, that one</SubmitButton>
                      <SubmitButton className="btn ghost sm" pendingText="…" formAction={answerPhotoCheck.bind(null, id, c.id, false)}>Not that one</SubmitButton>
                    </div>
                  </form>}
                </div>
              </div>))}
            {isSeller && o.status === 'awaiting_handoff' && <form action={postPhotoCheck.bind(null, id)} style={{ display: 'grid', gap: 10 }}>
              <PhotoPicker name="photo" max={1} hint="One clear photo of the item, with the size tag if you can." />
              <label className="f"><span>Note (optional)</span><input className="inp" id="pc-note" name="note" maxLength={200} placeholder="Last L on the table, $45" /></label>
              <div><SubmitButton className="btn sm" pendingText="Sending…">Send for approval</SubmitButton></div>
            </form>}
          </section>}

          {/* ----- beta: arranged directly ----- */}
          {direct && o.status === 'awaiting_handoff' && <section className="panel">
            <h3>{isBuyer ? 'Work it out with your hero' : 'Work it out with the fan'}</h3>
            <div className="notice"><b>Keep it safe.</b> Agree on price, payment and handoff in the thread below. Only you two (and the board admin) can see it. Meet in public at the show, or use a payment method with buyer protection, like PayPal Goods &amp; Services. Don’t send “friends &amp; family” payments to people you don’t know.</div>
            {isSeller && <form action={directHandedOff.bind(null, id)} style={{ display: 'grid', gap: 10 }}>
              <label className="f"><span>Tracking number (optional, if you mailed it)</span><input className="inp" id="tracking" name="tracking" maxLength={60} placeholder="9400 1000 0000 0000 0000 00" /></label>
              <div><SubmitButton pendingText="Saving…">I handed it over / shipped it</SubmitButton></div>
            </form>}
            {isBuyer && <form action={directConfirm.bind(null, id)}><SubmitButton className="btn ok" pendingText="Confirming…">It’s in my hands</SubmitButton></form>}
            <div className="row">
              <form action={directCancel.bind(null, id)}><SubmitButton className="btn danger sm" pendingText="…">Call off the deal</SubmitButton></form>
            </div>
            {report}
          </section>}
          {direct && o.status === 'handed_off' && <section className="panel">
            <h3>{isBuyer ? 'Your hero says it’s on the way' : 'Marked handed off'}</h3>
            {o.tracking_number && <div className="kv"><div><span>Tracking</span><b style={{ userSelect: 'all' }}>{o.tracking_number}</b></div></div>}
            <p className="dim" style={{ margin: 0 }}>{isBuyer ? 'Confirm only once it’s actually in your hands. That completes the deal and counts toward both your reputations.' : 'The fan confirms once it’s in their hands. That completes the deal and counts toward your reputation.'}</p>
            {isBuyer && <form action={directConfirm.bind(null, id)}><SubmitButton className="btn ok" pendingText="Confirming…">It’s in my hands</SubmitButton></form>}
            {report}
          </section>}
          {direct && o.status === 'disputed' && <section className="panel"><h3>Under review</h3><p className="dim" style={{ margin: 0 }}>The board admin is reviewing this deal and its thread. {o.dispute_reason ? `Reason: ${o.dispute_reason}` : ''}</p></section>}
          {direct && o.status === 'released' && <section className="panel"><h3>Complete</h3><p className="dim" style={{ margin: 0 }}>Deal done. You both earned reputation{isBuyer ? '. Enjoy the merch.' : '.'}</p></section>}
          {direct && o.status === 'cancelled' && <section className="panel"><h3>Called off</h3><p className="dim" style={{ margin: 0 }}>This deal was cancelled. The listing is back on the board.</p></section>}

          {/* ----- what to do next ----- */}
          {isBuyer && o.status === 'awaiting_payment' && <>
            <section className="panel">
              <h3>1 · Where should it go?</h3>
              <div className="notice"><b>Your hero will see this address on the shipping label they print.</b> It never appears on the board or in threads. If you’d rather not share your home address, use a PO box or work address.</div>
              {o.ship_to_masked && <p style={{ margin: 0 }}>Saved: <b>{o.ship_to_masked}</b>. Submit again to change it.</p>}
              <form action={saveShipTo.bind(null, id)} style={{ display: 'grid', gap: 12 }}><AddressFields prefix="to-" /><div><SubmitButton className="btn ghost" pendingText="Saving…">Save address</SubmitButton></div></form>
            </section>
            <section className="panel">
              <h3>2 · Pay {usd(o.total_cents)}</h3>
              <p className="dim" style={{ margin: 0 }}>Pay by {fmtWhen(o.pay_by)} or the order cancels. Payment is held by MerchBabes and goes to your hero only after you confirm it arrived.</p>
              <div className="row">
                <form action={startCheckout.bind(null, id)}><SubmitButton pendingText="Opening checkout…">{o.ship_to_masked ? `Pay ${usd(o.total_cents)}` : 'Add your address first'}</SubmitButton></form>
                <form action={backOut.bind(null, id)}><SubmitButton className="btn danger sm" pendingText="…">Back out</SubmitButton></form>
              </div>
            </section>
          </>}

          {isSeller && o.status === 'awaiting_payment' && <section className="panel">
            <h3>Waiting for the fan to pay</h3><p className="dim" style={{ margin: 0 }}>They have until {fmtWhen(o.pay_by)}. Don’t buy anything for this order until it shows as paid.</p>
            <form action={backOut.bind(null, id)}><SubmitButton className="btn danger sm" pendingText="…">Back out</SubmitButton></form>
          </section>}

          {isSeller && o.status === 'paid' && <section className="panel">
            <h3>Ship it by {fmtWhen(shipBy)}</h3>
            <p className="dim" style={{ margin: 0 }}>Shipping to <b style={{ color: 'var(--fg)' }}>{o.ship_to_masked}</b>. The full address prints on the label only. If it isn’t shipped in time, the fan is refunded automatically.</p>
            {!shipFrom ? <form action={saveShipFrom.bind(null, path)} style={{ display: 'grid', gap: 12 }}>
                <div className="mono dim">Your ship-from address · saved for future orders, never shown to fans</div>
                <AddressFields prefix="from-" /><div><SubmitButton className="btn ghost" pendingText="Saving…">Save ship-from address</SubmitButton></div></form>
              : <form action={buyLabel.bind(null, id)} style={{ display: 'grid', gap: 12 }}>
                <p style={{ margin: 0 }}>From: {shipFrom.name}, {shipFrom.city}, {shipFrom.state} · <Link href="/me/settings#ship-from" style={{ color: 'var(--ember)' }}>change</Link></p>
                <label className="f"><span>Package</span><select className="inp" id="parcel" name="parcel">{Object.entries(PARCELS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</select></label>
                <div><SubmitButton pendingText="Buying label…">Buy the cheapest tracked label</SubmitButton></div>
                <p className="faint" style={{ margin: 0, fontSize: 13 }}>MerchBabes pays for the label. It’s a 4×6 PDF.</p>
              </form>}
          </section>}

          {!direct && ['label_created', 'shipped', 'delivered', 'releasing', 'released', 'disputed'].includes(o.status) && o.tracking_number && <section className="panel">
            <div className="kv">
              <div><span>Carrier</span><b>{(o.carrier ?? '').toUpperCase()}</b></div>
              <div><span>Tracking</span><b style={{ userSelect: 'all' }}>{o.tracking_url ? <a href={o.tracking_url} target="_blank" rel="noopener" style={{ color: 'var(--ember)' }}>{o.tracking_number}</a> : o.tracking_number}</b></div>
              {isSeller && <div className="wide"><span>Ship to</span><b>{o.ship_to_masked}</b></div>}
            </div>
            {isSeller && o.status === 'label_created' && <div className="row"><a className="btn" href={`/orders/${id}/label`} target="_blank" rel="noopener">Download label (PDF)</a><span className="dim">Tracking updates when the carrier scans it.</span></div>}
          </section>}

          {isBuyer && ['label_created', 'shipped', 'delivered'].includes(o.status) && <section className="panel">
            <h3>{o.status === 'delivered' ? 'The carrier says it’s delivered' : 'On its way'}</h3>
            <p className="dim" style={{ margin: 0 }}>Confirm only once it’s in your hands. {autoRelease ? `If you don’t confirm or report a problem by ${fmtWhen(autoRelease)}, payment releases automatically.` : ''}</p>
            <form action={confirmDelivery.bind(null, id)}><SubmitButton className="btn ok" pendingText="Paying your hero…">It’s in my hands. Pay the hero.</SubmitButton></form>
            {report}
          </section>}
          {isBuyer && o.status === 'paid' && <section className="panel"><h3>Paid · waiting on your hero</h3><p className="dim" style={{ margin: 0 }}>They have until {fmtWhen(shipBy)} to ship, or you’re refunded automatically.</p>{report}</section>}
          {isSeller && ['shipped', 'delivered'].includes(o.status) && <section className="panel"><h3>{o.status === 'delivered' ? 'Delivered' : 'In transit'}</h3><p className="dim" style={{ margin: 0 }}>You’re paid when the fan confirms{autoRelease ? `, or automatically on ${fmtWhen(autoRelease)}` : ' or a few days after delivery'}.</p></section>}
          {!direct && o.status === 'disputed' && <section className="panel"><h3>Under review</h3><p className="dim" style={{ margin: 0 }}>Payment is frozen while the board admin looks into it. {o.dispute_reason ? `Reason: ${o.dispute_reason}` : ''}</p></section>}
          {o.status === 'releasing' && <section className="panel"><h3>Paying out</h3><p className="dim" style={{ margin: 0 }}>The transfer is in progress. If it stalls, it retries automatically.</p></section>}
          {!direct && o.status === 'released' && <section className="panel"><h3>Complete</h3><p className="dim" style={{ margin: 0 }}>{isSeller ? `${usd(o.item_cents)} was sent to your Stripe account. Stripe pays it out on your normal schedule.` : 'Your hero has been paid. Enjoy the merch.'}</p></section>}
          {o.status === 'refunded' && <section className="panel"><h3>Refunded</h3><p className="dim" style={{ margin: 0 }}>{isBuyer ? `${usd(o.total_cents)} is on its way back to your card. Banks take 5–10 days.` : 'The fan was refunded and the listing is back on the board.'}</p></section>}
          {!direct && o.status === 'cancelled' && <section className="panel"><h3>Cancelled</h3><p className="dim" style={{ margin: 0 }}>No money changed hands. The listing is back on the board.</p></section>}

          {o.status === 'released' && (isBuyer || isSeller) && revs && <DealReviews orderId={id} userId={user.id} otherName={isBuyer ? names[o.seller_id] : names[o.buyer_id]} reviews={revs as Review[]} />}

          {!!events?.length && <details><summary className="mono faint" style={{ cursor: 'pointer' }}>Order history</summary>
            <div className="list" style={{ marginTop: 10 }}>{(events as { type: string; created_at: string }[]).map((e, i) => <div key={i} className="li"><span>{e.type.replace(/_/g, ' ')}</span><span className="mono faint">{fmtWhen(e.created_at)}</span></div>)}</div></details>}
        </div>
        <Thread kind="order" id={id} userId={user.id} returnTo={path} names={names} canPost={open && (isBuyer || isSeller)} closedNote="This order is closed." />
      </div>
    </div>
  );
}
