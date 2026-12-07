import { publicDb } from '@/lib/supabase/public';
import { importToken, json } from '@/lib/importAuth';
import { todayISO } from '@/lib/shows';

export const dynamic = 'force-dynamic';

/**
 * Bands worth a nationwide tour-date lookup: followed bands first, then bands with open wants or drops,
 * then bands on fan-listed shows. Plus Ticketmaster ids already known, so the job skips the name search.
 */
export async function GET(req: Request) {
  if (!importToken(req)) return json({ error: 'Missing import code' }, 401);
  const s = publicDb(), t = todayISO();
  const [f, w, d, sh, a] = await Promise.all([
    s.from('follows').select('artist').limit(5000),
    s.from('wants').select('artist').eq('status', 'open').limit(2000),
    s.from('drops').select('artist').eq('status', 'available').limit(2000),
    s.from('shows').select('lineup').eq('source', 'user').gte('starts_on', t).limit(1000),
    s.from('artists').select('key,tm_id').not('tm_id', 'is', null).limit(10000),
  ]);
  const score = new Map<string, { name: string; n: number }>();
  const add = (name: string, weight: number) => {
    const k = name.trim().toLowerCase();
    if (!k) return;
    const cur = score.get(k) ?? { name: name.trim(), n: 0 };
    cur.n += weight; score.set(k, cur);
  };
  for (const r of (f.data ?? []) as { artist: string }[]) add(r.artist, 10);
  for (const r of (w.data ?? []) as { artist: string }[]) add(r.artist, 3);
  for (const r of (d.data ?? []) as { artist: string }[]) add(r.artist, 3);
  for (const r of (sh.data ?? []) as { lineup: string[] }[]) for (const x of r.lineup ?? []) add(x, 1);
  const names = [...score.values()].sort((x, y) => y.n - x.n).map((x) => x.name);
  const tm = Object.fromEntries(((a.data ?? []) as { key: string; tm_id: string }[]).map((r) => [r.key, r.tm_id]));
  return json({ names, tm });
}
