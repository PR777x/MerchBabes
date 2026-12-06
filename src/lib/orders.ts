import 'server-only';
import { admin } from '@/lib/supabase/admin';
import { stripe } from '@/lib/stripe';
import { refundLabel } from '@/lib/shippo';
import type { Order, OrderStatus } from '@/lib/types';

/*
 * Every money movement follows the same pattern:
 *   1. Claim the transition with a conditional UPDATE (status must still be what we expect).
 *      Only one caller can win, so a double click, a webhook retry and the cron job can't
 *      move money twice.
 *   2. Call Stripe with an idempotency key, and check for an existing transfer/refund first,
 *      since idempotency keys expire after 24 hours.
 *   3. Record the result. If step 3 fails, the order stays in 'releasing'/'refunding'
 *      and the daily cron retries it safely.
 */

export type Result = { ok: true } | { ok: false; message: string };
type Actor = { by: 'buyer' | 'admin'; userId: string } | { by: 'auto' };

export async function logEvent(orderId: string, type: string, actorId: string | null = null, detail: Record<string, unknown> = {}) {
  await admin().from('order_events').insert({ order_id: orderId, type, actor_id: actorId, detail });
}

async function getOrder(id: string) {
  const { data } = await admin().from('orders').select('*').eq('id', id).maybeSingle();
  return (data as Order | null) ?? null;
}

/** Compare-and-set: moves the order from `from` to `to` only if nobody changed it first. */
async function claim(id: string, from: OrderStatus, to: OrderStatus, extra: Record<string, unknown> = {}) {
  const { data } = await admin().from('orders').update({ status: to, ...extra }).eq('id', id).eq('status', from).select('*').maybeSingle();
  return (data as Order | null) ?? null;
}

const RELEASABLE: Record<Actor['by'], OrderStatus[]> = {
  buyer: ['label_created', 'shipped', 'delivered'],
  auto: ['delivered', 'releasing'],
  admin: ['paid', 'label_created', 'shipped', 'delivered', 'disputed', 'releasing'],
};

/** Pays the hero: transfers item_cents from the held charge to their connected account. */
export async function releaseOrder(orderId: string, actor: Actor): Promise<Result> {
  const cur = await getOrder(orderId);
  if (!cur) return { ok: false, message: 'Order not found.' };
  if (actor.by === 'buyer' && cur.buyer_id !== actor.userId) return { ok: false, message: 'Only the fan who paid can confirm delivery.' };
  if (!RELEASABLE[actor.by].includes(cur.status)) return { ok: false, message: 'This order can’t be completed right now.' };
  const o = cur.status === 'releasing' ? cur : await claim(orderId, cur.status, 'releasing');
  if (!o) return { ok: false, message: 'This order just changed. Reload and try again.' };

  const actorId = actor.by === 'auto' ? null : actor.userId;
  try {
    const { data: seller } = await admin().from('profiles').select('stripe_account_id').eq('id', o.seller_id).single();
    if (!seller?.stripe_account_id) throw new Error('Hero has no connected Stripe account');
    if (!o.charge_id) throw new Error('Order has no charge on record');

    const s = stripe();
    const existing = await s.transfers.list({ transfer_group: o.id, limit: 1 });
    const transfer = existing.data[0] ?? await s.transfers.create({
      amount: o.item_cents, currency: 'usd', destination: seller.stripe_account_id,
      transfer_group: o.id, source_transaction: o.charge_id, metadata: { order_id: o.id },
    }, { idempotencyKey: `release-${o.id}` });

    const { error } = await admin().rpc('mark_released', { p_order: o.id, p_transfer: transfer.id, p_actor: actorId });
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) {
    await logEvent(o.id, 'release_failed', actorId, { message: e instanceof Error ? e.message : String(e) });
    return { ok: false, message: 'The payout didn’t go through. It will retry automatically, and the board admin can see it.' };
  }
}

const REFUNDABLE: OrderStatus[] = ['paid', 'label_created', 'shipped', 'delivered', 'disputed', 'refunding'];

/** Refunds the fan in full and puts the listing back. */
export async function refundOrder(orderId: string, actorId: string | null, reason: string): Promise<Result> {
  const cur = await getOrder(orderId);
  if (!cur) return { ok: false, message: 'Order not found.' };
  if (!REFUNDABLE.includes(cur.status)) return { ok: false, message: 'This order can’t be refunded from its current state.' };
  if (!cur.payment_intent_id) return { ok: false, message: 'There’s no payment on record to refund.' };
  const o = cur.status === 'refunding' ? cur : await claim(orderId, cur.status, 'refunding');
  if (!o) return { ok: false, message: 'This order just changed. Reload and try again.' };

  try {
    const s = stripe();
    const prior = await s.refunds.list({ payment_intent: o.payment_intent_id!, limit: 1 });
    const refund = prior.data.find((r: { status: string | null }) => r.status !== 'failed' && r.status !== 'canceled')
      ?? await s.refunds.create({ payment_intent: o.payment_intent_id!, metadata: { order_id: o.id } }, { idempotencyKey: `refund-${o.id}` });
    // Unused labels get their postage back; a label already scanned by the carrier can't be refunded.
    if (o.shippo_transaction_id && !o.shipped_at) await refundLabel(o.shippo_transaction_id);
    await admin().from('orders').update({ refund_id: refund.id }).eq('id', o.id);
    const { error } = await admin().rpc('close_order', { p_order: o.id, p_status: 'refunded', p_detail: { refund: refund.id, reason, by: actorId } });
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) {
    await logEvent(o.id, 'refund_failed', actorId, { message: e instanceof Error ? e.message : String(e) });
    return { ok: false, message: 'The refund didn’t go through. It will retry automatically, and the board admin can see it.' };
  }
}

/** Cancels an order nobody has paid for yet. A payment that lands afterwards is refunded by the webhook. */
export async function cancelUnpaid(orderId: string, actorId: string | null, reason: string): Promise<Result> {
  const o = await claim(orderId, 'awaiting_payment', 'awaiting_payment');
  if (!o) return { ok: false, message: 'This order is already paid or closed.' };
  if (o.checkout_session_id) {
    try { await stripe().checkout.sessions.expire(o.checkout_session_id); } catch { /* already expired or completed */ }
  }
  const { error } = await admin().rpc('close_order', { p_order: o.id, p_status: 'cancelled', p_detail: { reason, by: actorId } });
  return error ? { ok: false, message: error.message } : { ok: true };
}
