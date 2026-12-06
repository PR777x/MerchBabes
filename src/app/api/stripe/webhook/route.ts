import type Stripe from 'stripe';
import { stripe } from '@/lib/stripe';
import { env } from '@/lib/env';
import { admin } from '@/lib/supabase/admin';
import { logEvent } from '@/lib/orders';
import { notify, notifyAdmins } from '@/lib/notify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/*
 * One endpoint for both Stripe webhooks: your platform's events and your connected
 * accounts' events. Each has its own signing secret, so try both.
 */
function verify(body: string, sig: string): Stripe.Event | null {
  for (const secret of env.stripeWebhookSecrets) {
    try { return stripe().webhooks.constructEvent(body, sig, secret); } catch { /* try the next secret */ }
  }
  return null;
}

export async function POST(req: Request) {
  const sig = req.headers.get('stripe-signature');
  const body = await req.text();
  const event = sig ? verify(body, sig) : null;
  if (!event) return new Response('Invalid signature', { status: 400 });

  const svc = admin();
  // Each event is handled once. A duplicate delivery hits the primary key and is acknowledged.
  const { error: dup } = await svc.from('stripe_events').insert({ id: event.id, type: event.type });
  if (dup) return new Response(dup.code === '23505' ? 'Already handled' : 'Retry', { status: dup.code === '23505' ? 200 : 500 });

  try {
    await handle(event);
    return new Response('ok');
  } catch (e) {
    // Forget the event so Stripe's retry gets processed.
    await svc.from('stripe_events').delete().eq('id', event.id);
    console.error('stripe webhook failed', event.type, e);
    return new Response('Handler error', { status: 500 });
  }
}

async function handle(event: Stripe.Event) {
  const svc = admin();
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      const orderId = session.metadata?.order_id;
      if (!orderId || session.payment_status !== 'paid') return;
      const piId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
      if (!piId) return;
      const pi = await stripe().paymentIntents.retrieve(piId);
      const chargeId = typeof pi.latest_charge === 'string' ? pi.latest_charge : pi.latest_charge?.id ?? null;

      const { data: paid } = await svc.from('orders')
        .update({ status: 'paid', paid_at: new Date().toISOString(), payment_intent_id: piId, charge_id: chargeId, checkout_session_id: session.id })
        .eq('id', orderId).eq('status', 'awaiting_payment').select('id').maybeSingle();
      if (paid) {
        await logEvent(orderId, 'paid', null, { amount: session.amount_total });
        const { data: o } = await svc.from('orders').select('seller_id,title').eq('id', orderId).single();
        await notify(o?.seller_id, { subject: `Paid, time to ship: ${o?.title}`, body: 'The fan paid. Buy the label in the app and ship within 7 days, or the fan is refunded automatically.', path: `/orders/${orderId}`, cta: 'Buy the label' });
        return;
      }

      // The order was cancelled first, or this is a second checkout for an order already paid.
      const { data: cur } = await svc.from('orders').select('payment_intent_id').eq('id', orderId).maybeSingle();
      if (cur?.payment_intent_id !== piId) {
        const r = await stripe().refunds.create({ payment_intent: piId, metadata: { order_id: orderId, reason: 'late_or_duplicate' } }, { idempotencyKey: `late-${piId}` });
        await logEvent(orderId, 'late_payment_refunded', null, { payment_intent: piId, refund: r.id });
      }
      return;
    }
    case 'charge.refunded': {
      // Covers refunds issued from the Stripe dashboard.
      const charge = event.data.object as Stripe.Charge;
      if (!charge.refunded) return; // partial refund: leave for the admin
      const { data: o } = await svc.from('orders').select('id,status').eq('charge_id', charge.id).maybeSingle();
      if (!o || ['refunded', 'cancelled', 'released'].includes(o.status)) return;
      await svc.from('orders').update({ status: 'refunding' }).eq('id', o.id).eq('status', o.status);
      await svc.rpc('close_order', { p_order: o.id, p_status: 'refunded', p_detail: { source: 'stripe_dashboard' } });
      return;
    }
    case 'charge.dispute.created': {
      const dispute = event.data.object as Stripe.Dispute;
      const chargeId = typeof dispute.charge === 'string' ? dispute.charge : dispute.charge.id;
      const { data: o } = await svc.from('orders').select('id,status').eq('charge_id', chargeId).maybeSingle();
      if (!o) return;
      if (['paid', 'label_created', 'shipped', 'delivered'].includes(o.status)) {
        await svc.from('orders').update({ status: 'disputed', dispute_reason: `Card chargeback opened (${dispute.reason})` }).eq('id', o.id).eq('status', o.status);
      }
      await logEvent(o.id, 'chargeback', null, { dispute: dispute.id, reason: dispute.reason, amount: dispute.amount });
      await notifyAdmins({ subject: 'Card chargeback opened', body: `Reason: ${dispute.reason}. Respond in the Stripe dashboard before the deadline.`, path: `/orders/${o.id}`, cta: 'Open the order' });
      return;
    }
    case 'account.updated': {
      const acct = event.data.object as Stripe.Account;
      const ready = acct.capabilities?.transfers === 'active' && !!acct.details_submitted && !!acct.payouts_enabled;
      await svc.from('profiles').update({ payouts_ready: ready }).eq('stripe_account_id', acct.id);
      return;
    }
    default:
      return;
  }
}
