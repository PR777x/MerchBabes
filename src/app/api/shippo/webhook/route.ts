import { env } from '@/lib/env';
import { syncTracking } from '@/lib/tracking';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/*
 * Shippo calls /api/shippo/webhook?token=SHIPPO_WEBHOOK_TOKEN on "track_updated".
 * The payload is only used as a hint: syncTracking re-reads the status from Shippo's API,
 * so a forged request can't mark anything delivered.
 */
export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get('token');
  if (!token || token !== env.shippoWebhookToken) return new Response('Forbidden', { status: 403 });
  const body = await req.json().catch(() => null) as { data?: { tracking_number?: string } } | null;
  const tn = body?.data?.tracking_number;
  if (tn) await syncTracking(tn);
  return new Response('ok');
}
