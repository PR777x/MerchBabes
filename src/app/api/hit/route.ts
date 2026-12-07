import { createHash } from 'crypto';
import { admin } from '@/lib/supabase/admin';
import { currentUser } from '@/lib/supabase/server';
import { group } from '@/lib/traffic';

export const dynamic = 'force-dynamic';

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse/i;

/** Privacy-light page counter: a path group plus a hashed random ID from the browser. No IPs, no cookies, no third parties. */
export async function POST(req: Request) {
  try {
    if (BOT.test(req.headers.get('user-agent') || '')) return new Response(null, { status: 204 });
    const b = await req.json().catch(() => ({}));
    const vid = typeof b.v === 'string' && /^[a-z0-9]{8,40}$/i.test(b.v) ? b.v : null;
    if (!vid) return new Response(null, { status: 204 });
    const user = await currentUser().catch(() => null);
    const day = new Date().toISOString().slice(0, 10);
    const hashed = createHash('sha256').update(`${vid}:${day}`).digest('hex'); // daily-salted: can't follow a visitor across days
    await admin().rpc('record_hit', { p_path: group(String(b.p || '/')), p_vid: hashed, p_signed_in: !!user });
  } catch { /* counting must never break a page */ }
  return new Response(null, { status: 204 });
}
