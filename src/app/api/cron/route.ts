import { env } from '@/lib/env';
import { admin } from '@/lib/supabase/admin';
import { cancelUnpaid, refundOrder, releaseOrder } from '@/lib/orders';
import { syncTracking } from '@/lib/tracking';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
const hoursAgo = (n: number) => new Date(Date.now() - n * 3600000).toISOString();

/** Daily housekeeping. Vercel calls this with "Authorization: Bearer CRON_SECRET". */
export async function GET(req: Request) {
  if (req.headers.get('authorization') !== `Bearer ${env.cronSecret}`) return new Response('Forbidden', { status: 403 });
  const svc = admin();
  const { data: settings } = await svc.from('app_settings').select('key,value');
  const cfg = Object.fromEntries((settings ?? []).map((r: { key: string; value: number }) => [r.key, r.value]));
  const shipDays = cfg.ship_window_days ?? 7, releaseDays = cfg.auto_release_days ?? 3;
  const report: Record<string, number> = {};
  const bump = (k: string) => { report[k] = (report[k] ?? 0) + 1; };

  // 1. Unpaid past the deadline: cancel and reopen the listing.
  const { data: unpaid } = await svc.from('orders').select('id').eq('status', 'awaiting_payment').lt('pay_by', new Date().toISOString()).limit(100);
  for (const o of unpaid ?? []) if ((await cancelUnpaid(o.id, null, 'payment_window_expired')).ok) bump('cancelled_unpaid');

  // 2. Catch tracking updates a webhook may have missed.
  const { data: moving } = await svc.from('orders').select('tracking_number').in('status', ['label_created', 'shipped']).not('tracking_number', 'is', null).limit(100);
  for (const o of moving ?? []) { try { await syncTracking(o.tracking_number); bump('tracking_checked'); } catch { bump('tracking_errors'); } }

  // 3. Paid but never shipped: refund the fan.
  const { data: noLabel } = await svc.from('orders').select('id').eq('status', 'paid').lt('paid_at', daysAgo(shipDays)).limit(50);
  const { data: noScan } = await svc.from('orders').select('id').eq('status', 'label_created').lt('label_at', daysAgo(shipDays)).limit(50);
  for (const o of [...(noLabel ?? []), ...(noScan ?? [])]) if ((await refundOrder(o.id, null, 'not_shipped_in_time')).ok) bump('refunded_not_shipped');

  // 4. Delivered and the fan never confirmed or reported a problem: pay the hero.
  const { data: delivered } = await svc.from('orders').select('id').eq('status', 'delivered').lt('delivered_at', daysAgo(releaseDays)).limit(50);
  for (const o of delivered ?? []) if ((await releaseOrder(o.id, { by: 'auto' })).ok) bump('auto_released');

  // 5. Retry payouts and refunds that failed partway.
  const { data: stuck } = await svc.from('orders').select('id,status').in('status', ['releasing', 'refunding']).lt('updated_at', hoursAgo(1)).limit(50);
  for (const o of stuck ?? []) {
    const r = o.status === 'releasing' ? await releaseOrder(o.id, { by: 'auto' }) : await refundOrder(o.id, null, 'retry');
    bump(r.ok ? `retried_${o.status}` : `still_stuck_${o.status}`);
  }
  return Response.json({ ok: true, ...report });
}
