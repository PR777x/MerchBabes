import { createHash } from 'crypto';
import { admin } from '@/lib/supabase/admin';
import { currentUser } from '@/lib/supabase/server';
import { group } from '@/lib/traffic';

export const dynamic = 'force-dynamic';

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse/i;

/**
 * Page counter: a path group plus a hashed random ID from the browser. No IPs, no cookies, no third parties.
 * For signed-in members it also adds one to that account's page count for the day (admin People tab).
 */
export async function POST(req: Request) {
  try {
    if (BOT.test(req.headers.get('user-agent') || '')) return new Response(null, { status: 204 });
    const b = await req.json().catch(() => ({}));
    const vid = typeof b.v === 'string' && /^[a-z0-9]{8,40}$/i.test(b.v) ? b.v : null;
    if (!vid) return new Response(null, { status: 204 });
    const user = await currentUser().catch(() => null);
    const day = new Date().toISOString().slice(0, 10);
    const hashed = createHash('sha256').update(`${vid}:${day}`).digest('hex'); // daily-salted: can't follow a visitor across days
    const path = group(String(b.p || '/'));
    await Promise.all([
      admin().rpc('record_hit', { p_path: path, p_vid: hashed, p_signed_in: !!user }),
      user ? admin().rpc('record_user_hit', { p_user: user.id, p_path: path }) : Promise.resolve(),
    ]);
  } catch { /* counting must never break a page */ }
  return new Response(null, { status: 204 });
}
