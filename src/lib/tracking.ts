import 'server-only';
import { admin } from '@/lib/supabase/admin';
import { getTracking } from '@/lib/shippo';
import { logEvent } from '@/lib/orders';
import { notify } from '@/lib/notify';

/** Re-reads a tracking number from Shippo and moves the order forward. Never trusts webhook payloads. */
export async function syncTracking(trackingNumber: string) {
  const svc = admin();
  const { data: o } = await svc.from('orders').select('id,status,carrier,tracking_number,buyer_id,seller_id,title')
    .eq('tracking_number', trackingNumber).in('status', ['label_created', 'shipped']).maybeSingle();
  if (!o?.carrier) return;
  const t = await getTracking(o.carrier, trackingNumber);
  const now = new Date().toISOString();
  if (t.status === 'TRANSIT' && o.status === 'label_created') {
    const { data } = await svc.from('orders').update({ status: 'shipped', shipped_at: now }).eq('id', o.id).eq('status', 'label_created').select('id').maybeSingle();
    if (data) await logEvent(o.id, 'shipped');
  } else if (t.status === 'DELIVERED') {
    const { data } = await svc.from('orders').update({ status: 'delivered', delivered_at: now })
      .eq('id', o.id).in('status', ['label_created', 'shipped']).select('id').maybeSingle();
    if (data) {
      await logEvent(o.id, 'delivered');
      await notify(o.buyer_id, { subject: `Delivered: ${o.title}`, body: 'The carrier says it was delivered. Once it’s in your hands, confirm it so your hero gets paid. If something’s wrong, report it before confirming.', path: `/orders/${o.id}`, cta: 'Confirm delivery' });
    }
  } else if (t.status === 'RETURNED' || t.status === 'FAILURE') {
    const { data } = await svc.from('orders').update({ status: 'disputed', dispute_reason: `Carrier reported ${t.status.toLowerCase()}` })
      .eq('id', o.id).eq('status', o.status).select('id').maybeSingle();
    if (data) await logEvent(o.id, 'carrier_problem', null, { status: t.status });
  }
}
