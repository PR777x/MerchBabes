import { importToken, json } from '@/lib/importAuth';
import { listDuplicates } from '@/lib/importShows';
import { isResale, norm } from '@/lib/sameShow';

export const dynamic = 'force-dynamic';

/**
 * Upcoming shows with more than one page, for scripts/list-duplicates.mjs. Read-only, and only what the site already shows
 * everyone. `separate` holds the look-alikes that are NOT joined: same act, venue and date at different times.
 */
export async function GET(req: Request) {
  if (!importToken(req)) return json({ error: 'Missing import code' }, 401);
  try {
    const { checked, groups, rows } = await listDuplicates();
    const copies = new Set(groups.flatMap((g) => g.slice(1).map((r) => r.id)));
    const nights = new Map<string, typeof rows>();
    for (const r of rows) if (!copies.has(r.id)) { const k = [r.date, norm(r.lineup[0] || r.name), norm(r.city)].join('|'); nights.set(k, [...(nights.get(k) ?? []), r]); }
    const separate = [...nights.values()].filter((g) => g.length > 1).map((g) => g.map((r) => ({ id: r.id, name: r.name, date: r.date, time: r.time, venue: r.venue, city: r.city, resale: isResale({ id: r.external_id, url: r.url }), activity: r.activity })));
    return json({ checked, groups, separate });
  } catch (e) { return json({ error: (e as Error).message }, 500); }
}
