'use server';
import { redirect } from 'next/navigation';
import { db, requireUser } from '@/lib/supabase/server';
import { admin, isAdmin, isSuspended } from '@/lib/supabase/admin';
import { stripe } from '@/lib/stripe';
import { env } from '@/lib/env';
import { buyCheapestLabel, PARCELS, ShippingError, type ParcelKey } from '@/lib/shippo';
import { cancelUnpaid, logEvent, refundOrder, releaseOrder } from '@/lib/orders';
import { maskAddress, text } from '@/lib/format';
import type { Order } from '@/lib/types';
import { back } from './util';
import { notify, notifyAdmins } from '@/lib/notify';

const STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR'.split(' '));

function readAddress(form: FormData, path: string) {
  const a = {
    name: text(form.get('name'), 80), street1: text(form.get('street1'), 120), street2: text(form.get('street2'), 120),
    city: text(form.get('city'), 60), state: text(form.get('state'), 2).toUpperCase(), zip: text(form.get('zip'), 10),
    country: 'US', phone: text(form.get('phone'), 30),
  };
  if (!a.name || !a.street1 || !a.city) back(path, 'Fill in name, street and city.');
  if (!STATES.has(a.state)) back(path, 'Use a two-letter US state code, like PA.');
  if (!/^\d{5}(-\d{4})?$/.test(a.zip)) back(path, 'Enter a 5-digit ZIP code.');
  return a;
}

/** Loads the order as the signed-in user (row-level security decides whether they can see it). */
async function myOrder(id: string) {
  const user = await requireUser(`/orders/${id}`);
  const s = await db();
  const { data } = await s.from('orders').select('*').eq('id', id).maybeSingle();
  if (!data) back('/orders', 'Order not found.');
  return { user, o: data as Order };
}

// ---------- fan ----------
export async function saveShipTo(orderId: string, form: FormData) {
  const path = `/orders/${orderId}`;
  const { user, o } = await myOrder(orderId);
  if (o.buyer_id !== user.id) back(path, 'Only the fan can set the shipping address.');
  if (o.status !== 'awaiting_payment') back(path, 'The address is locked once you’ve paid.');
  const a = readAddress(form, path);
  const svc = admin();
  const { error } = await svc.from('order_addresses').upsert({ order_id: o.id, ...a });
  if (error) back(path, 'The address didn’t save. Try again.');
  await svc.from('orders').update({ ship_to_masked: maskAddress(a) }).eq('id', o.id).eq('status', 'awaiting_payment');
  back(path, 'Address saved. Your hero sees only a masked version here.', 'm');
}

export async function startCheckout(orderId: string) {
  const path = `/orders/${orderId}`;
  const { user, o } = await myOrder(orderId);
  if (o.buyer_id !== user.id) back(path, 'Only the fan can pay for this order.');
  if (o.status !== 'awaiting_payment') back(path, 'This order is already paid or closed.');
  if (new Date(o.pay_by) < new Date()) back(path, 'The payment window has closed.');
  if (!o.ship_to_masked) back(path, 'Add your shipping address first.');

  const s = stripe();
  // Reuse an open session so a double click doesn't create two payments.
  if (o.checkout_session_id) {
    const prev = await s.checkout.sessions.retrieve(o.checkout_session_id).catch(() => null);
    if (prev?.status === 'open' && prev.url) redirect(prev.url);
  }
  const line = (name: string, cents: number) => ({ quantity: 1, price_data: { currency: 'usd', unit_amount: cents, product_data: { name } } });
  const session = await s.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    customer_email: user.email ?? undefined,
    client_reference_id: o.id,
    line_items: [
      line(`${o.title}${o.size && o.size !== 'None' ? ` (${o.size})` : ''}`, o.item_cents),
      line('Shipping · tracked', o.shipping_cents),
      line('MerchBabes trust fee', o.fee_cents),
    ],
    metadata: { order_id: o.id },
    payment_intent_data: { transfer_group: o.id, metadata: { order_id: o.id } },
    expires_at: Math.floor(Math.min(Date.now() + 23.5 * 3600e3, new Date(o.pay_by).getTime() + 1800e3) / 1000),
    success_url: `${env.siteUrl}/orders/${o.id}?m=${encodeURIComponent('Payment received. It’s held until you confirm delivery.')}`,
    cancel_url: `${env.siteUrl}/orders/${o.id}`,
  });
  await admin().from('orders').update({ checkout_session_id: session.id }).eq('id', o.id).eq('status', 'awaiting_payment');
  redirect(session.url!);
}

export async function backOut(orderId: string) {
  const path = `/orders/${orderId}`;
  const { user, o } = await myOrder(orderId);
  if (o.status !== 'awaiting_payment') back(path, 'Paid orders can’t be cancelled here. Report a problem instead.');
  const r = await cancelUnpaid(o.id, user.id, o.buyer_id === user.id ? 'fan_backed_out' : 'hero_backed_out');
  if (!r.ok) back(path, r.message);
  back(path, 'Order cancelled. The listing is back on the board.', 'm');
}

export async function confirmDelivery(orderId: string) {
  const path = `/orders/${orderId}`;
  const { user } = await myOrder(orderId);
  const r = await releaseOrder(orderId, { by: 'buyer', userId: user.id });
  back(path, r.ok ? 'Confirmed. Your hero has been paid and you both earned reputation.' : r.message, r.ok ? 'm' : 'e');
}

export async function reportProblem(orderId: string, form: FormData) {
  const path = `/orders/${orderId}`;
  const { user, o } = await myOrder(orderId);
  const direct = o.mode === 'direct';
  if (o.buyer_id !== user.id && !(direct && o.seller_id === user.id)) back(path, 'Only the fan can report a problem.');
  const reason = text(form.get('reason'), 600);
  if (reason.length < 10) back(path, 'Tell the admin what went wrong, in a sentence or two.');
  if (await isSuspended(user.id)) back(path, `Your account is suspended, so you can only finish this deal. For a problem, email ${process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'the board admin'}.`);
  const { data } = await admin().from('orders').update({ status: 'disputed', dispute_reason: reason })
    .eq('id', o.id).in('status', direct ? ['awaiting_handoff', 'handed_off'] : ['paid', 'label_created', 'shipped', 'delivered']).select('id').maybeSingle();
  if (!data) back(path, 'This order can’t be disputed from its current state.');
  await logEvent(o.id, 'disputed', user.id, { reason });
  const other = o.buyer_id === user.id ? o.seller_id : o.buyer_id;
  await notify(other, { subject: `Problem reported: ${o.title}`, body: direct ? `A problem was reported on this deal and the board admin is reviewing it. Reason: ${reason}` : `The fan reported a problem, so payment is on hold while the admin reviews it. Reason: ${reason}`, path, cta: 'Open the order' });
  await notifyAdmins({ subject: `Dispute: ${o.title}`, body: reason, path: '/admin', cta: 'Review it' });
  back(path, direct ? 'Reported. The board admin will review this deal and its thread.' : 'Reported. Payment is frozen until the board admin reviews it.', 'm');
}

// ---------- hero ----------
export async function saveShipFrom(returnTo: string, form: FormData) {
  const user = await requireUser(returnTo);
  const a = readAddress(form, returnTo);
  const s = await db();
  const { error } = await s.from('ship_from').upsert({ owner_id: user.id, ...a });
  if (error) back(returnTo, 'Your ship-from address didn’t save. Try again.');
  back(returnTo, 'Ship-from address saved.', 'm');
}

export async function buyLabel(orderId: string, form: FormData) {
  const path = `/orders/${orderId}`;
  const { user, o } = await myOrder(orderId);
  if (o.seller_id !== user.id) back(path, 'Only the hero can buy the label.');
  if (o.status !== 'paid') back(path, o.status === 'awaiting_payment' ? 'Wait until the fan pays.' : 'A label already exists for this order.');
  const parcel = String(form.get('parcel')) as ParcelKey;
  if (!(parcel in PARCELS)) back(path, 'Pick a package type.');

  const svc = admin();
  const [{ data: from }, { data: to }, { data: maxRow }, { data: buyer }] = await Promise.all([
    svc.from('ship_from').select('*').eq('owner_id', user.id).maybeSingle(),
    svc.from('order_addresses').select('*').eq('order_id', o.id).maybeSingle(),
    svc.from('app_settings').select('value').eq('key', 'max_label_cents').single(),
    svc.auth.admin.getUserById(o.buyer_id),
  ]);
  if (!from) back(path, 'Add your ship-from address first.');
  if (!to) back(path, 'The fan’s address is missing. Ask the board admin.');

  // Claim the order first so two clicks can't buy two labels.
  const { data: claimed } = await svc.from('orders').update({ label_at: new Date().toISOString() })
    .eq('id', o.id).eq('status', 'paid').is('shippo_transaction_id', null).is('label_at', null).select('id').maybeSingle();
  if (!claimed) back(path, 'A label is already being created. Reload in a moment.');

  try {
    const label = await buyCheapestLabel(
      { name: from.name, street1: from.street1, street2: from.street2, city: from.city, state: from.state, zip: from.zip, country: 'US', phone: from.phone, email: user.email ?? undefined },
      { name: to.name, street1: to.street1, street2: to.street2, city: to.city, state: to.state, zip: to.zip, country: 'US', phone: to.phone, email: buyer?.user?.email ?? undefined },
      parcel, maxRow?.value ?? 1500, o.id);
    await svc.from('orders').update({
      status: 'label_created', shippo_transaction_id: label.transactionId, label_url: label.labelUrl, label_cost_cents: label.costCents,
      carrier: label.carrier, tracking_number: label.trackingNumber, tracking_url: label.trackingUrl,
    }).eq('id', o.id);
    await logEvent(o.id, 'label_created', user.id, { carrier: label.carrier, cost: label.costCents });
    await notify(o.buyer_id, { subject: `Shipping soon: ${o.title}`, body: `Your hero bought a ${label.carrier.toUpperCase()} label. Tracking: ${label.trackingNumber}`, path, cta: 'Track it' });
  } catch (e) {
    await svc.from('orders').update({ label_at: null }).eq('id', o.id).eq('status', 'paid');
    back(path, e instanceof ShippingError ? e.message : 'The label purchase failed. Check your ship-from address and try again.');
  }
  back(path, 'Label ready. Print it, pack it, and drop it off. Tracking updates automatically.', 'm');
}

// ---------- admin ----------
export async function adminResolve(orderId: string, action: 'refund' | 'release') {
  const user = await requireUser('/admin');
  if (!(await isAdmin(user.id))) back('/', 'Admins only.');
  const { data: o } = await admin().from('orders').select('mode').eq('id', orderId).maybeSingle();
  if (o?.mode === 'direct') back('/admin', 'That’s a beta direct deal. Use Mark complete or Cancel deal.');
  const r = action === 'refund' ? await refundOrder(orderId, user.id, 'admin_decision') : await releaseOrder(orderId, { by: 'admin', userId: user.id });
  back('/admin', r.ok ? (action === 'refund' ? 'Refunded in full.' : 'Paid out to the hero.') : r.message, r.ok ? 'm' : 'e');
}

// ---------- beta: arranged directly (no Stripe) ----------
function rpcMessage(error: { message?: string } | null, fallback: string) {
  const m = error?.message ?? '';
  return m && !/permission|function|schema|violates/i.test(m) ? m : fallback;
}

export async function directHandedOff(orderId: string, form: FormData) {
  const path = `/orders/${orderId}`;
  const { user, o } = await myOrder(orderId);
  if (o.mode !== 'direct' || o.seller_id !== user.id) back(path, 'Only the hero can mark this handed off.');
  const tracking = text(form.get('tracking'), 60);
  const { error } = await (await db()).rpc('direct_handed_off', { p_order: o.id, p_tracking: tracking || null });
  if (error) back(path, rpcMessage(error, 'That didn’t save. Reload and try again.'));
  await notify(o.buyer_id, {
    subject: `Handed off: ${o.title}`,
    body: tracking ? `Your hero says it’s shipped. Tracking: ${tracking}. Confirm once it’s in your hands.` : 'Your hero says they handed it over. Confirm once it’s in your hands.',
    path, cta: 'Confirm it',
  });
  back(path, 'Marked handed off. The fan confirms once it’s in their hands.', 'm');
}

export async function directConfirm(orderId: string) {
  const path = `/orders/${orderId}`;
  const { user, o } = await myOrder(orderId);
  if (o.mode !== 'direct' || o.buyer_id !== user.id) back(path, 'Only the fan can confirm they got it.');
  const { error } = await (await db()).rpc('direct_confirm', { p_order: o.id });
  if (error) back(path, rpcMessage(error, 'That didn’t save. Reload and try again.'));
  await notify(o.seller_id, { subject: `Deal complete: ${o.title}`, body: 'The fan confirmed it’s in their hands. You both earned reputation.', path, cta: 'See the deal' });
  back(path, 'Done. You both earned reputation.', 'm');
}

export async function directCancel(orderId: string) {
  const path = `/orders/${orderId}`;
  const { user, o } = await myOrder(orderId);
  if (o.mode !== 'direct') back(path, 'Use Back out on this order.');
  const { error } = await (await db()).rpc('direct_cancel', { p_order: o.id });
  if (error) back(path, rpcMessage(error, 'That didn’t save. Reload and try again.'));
  const other = o.buyer_id === user.id ? o.seller_id : o.buyer_id;
  await notify(other, { subject: `Deal called off: ${o.title}`, body: o.kind === 'want' ? 'The deal was cancelled and the want is back on the board.' : 'The deal was cancelled and the unit is back on the drop.', path, cta: 'See the deal' });
  back(path, 'Deal cancelled. The listing is back on the board.', 'm');
}

export async function adminDirectResolve(orderId: string, outcome: 'complete' | 'cancel') {
  const user = await requireUser('/admin');
  if (!(await isAdmin(user.id))) back('/', 'Admins only.');
  const svc = admin();
  const { data: o } = await svc.from('orders').select('*').eq('id', orderId).maybeSingle();
  if (!o || o.mode !== 'direct') back('/admin', 'Order not found.');
  const { error } = await svc.rpc('direct_resolve', { p_order: orderId, p_outcome: outcome });
  if (error) back('/admin', 'That didn’t work. Reload and try again.');
  const note = outcome === 'complete'
    ? { subject: `Resolved: ${o.title}`, body: 'The board admin marked this deal complete.', path: `/orders/${orderId}`, cta: 'See the deal' }
    : { subject: `Resolved: ${o.title}`, body: 'The board admin cancelled this deal. The listing is back on the board.', path: `/orders/${orderId}`, cta: 'See the deal' };
  await notify(o.buyer_id, note); await notify(o.seller_id, note);
  back('/admin', outcome === 'complete' ? 'Marked complete.' : 'Deal cancelled.', 'm');
}
