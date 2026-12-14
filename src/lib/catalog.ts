/** A band's tour merch, pieced together from price-board reports and drops across its shows. */
export type CatalogItem = { key: string; name: string; cents: number | null; seen: number; last: string; photo: string | null; soldOutAt: number };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(the|a|an|tour|official|merch)\b/g, ' ').replace(/\s+/g, ' ').trim();
const median = (xs: number[]) => { if (!xs.length) return null; const v = [...xs].sort((a, b) => a - b), m = Math.floor(v.length / 2); return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2); };

export function buildCatalog(
  prices: { item: string; price_cents: number; created_at: string }[],
  drops: { item: string; price_cents: number; photo_urls: string[] | null; created_at: string }[],
  stock: { item: string; sold_out: boolean; show_id: string }[],
): CatalogItem[] {
  const m = new Map<string, { names: Map<string, number>; cents: number[]; seen: number; last: string; photo: string | null; out: Set<string> }>();
  const get = (item: string) => {
    const k = norm(item);
    if (!k) return null;
    const e = m.get(k) ?? { names: new Map<string, number>(), cents: [] as number[], seen: 0, last: '', photo: null as string | null, out: new Set<string>() };
    e.names.set(item.trim(), (e.names.get(item.trim()) ?? 0) + 1);
    m.set(k, e);
    return e;
  };
  for (const p of prices) { const e = get(p.item); if (!e) continue; e.cents.push(p.price_cents); e.seen++; if (p.created_at > e.last) e.last = p.created_at; }
  for (const d of drops) { const e = get(d.item); if (!e) continue; e.seen++; if (d.created_at > e.last) e.last = d.created_at; if (!e.photo && d.photo_urls?.[0]) e.photo = d.photo_urls[0]; }
  for (const r of stock) { const e = m.get(norm(r.item)); if (e && r.sold_out) e.out.add(r.show_id); }
  return [...m.entries()].map(([key, e]) => ({
    key, name: [...e.names.entries()].sort((a, b) => b[1] - a[1])[0][0], cents: median(e.cents), seen: e.seen, last: e.last, photo: e.photo, soldOutAt: e.out.size,
  })).sort((a, b) => b.seen - a.seen || b.last.localeCompare(a.last)).slice(0, 18);
}

export type TablePrice = { cents: number; reports: number; scope: 'show' | 'tour' };
type Q = { from: (t: string) => any };

/**
 * What fans reported paying at the merch table for this item: at its show when we have reports,
 * otherwise across the band's shows in the last six months. Null when nobody has reported it.
 * Listings show it next to the asking price, so a fair markup for the run is easy to see.
 */
export async function tablePrice(s: Q, artist: string, item: string, showId?: string | null): Promise<TablePrice | null> {
  const want = norm(item);
  if (!want || !artist.trim()) return null;
  const same = (x: string) => { const k = norm(x); return !!k && (k === want || (k.length >= 4 && want.length >= 4 && (k.includes(want) || want.includes(k)))); };
  const pick = (rows: { item: string; price_cents: number }[] | null) => (rows ?? []).filter((r) => same(r.item)).map((r) => r.price_cents);
  if (showId) {
    const { data } = await s.from('merch_prices').select('item,price_cents').eq('show_id', showId).limit(200);
    const c = pick(data);
    if (c.length) return { cents: median(c)!, reports: c.length, scope: 'show' };
  }
  const key = artist.trim().toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`);
  const since = new Date(Date.now() - 183 * 864e5).toISOString().slice(0, 10);
  const { data: shows } = await s.from('shows').select('id').neq('status', 'removed').like('lineup_key', `%|${key}|%`).gte('starts_on', since).limit(300);
  const ids = ((shows ?? []) as { id: string }[]).map((x) => x.id);
  if (!ids.length) return null;
  const { data } = await s.from('merch_prices').select('item,price_cents').in('show_id', ids).limit(1000);
  const c = pick(data);
  return c.length ? { cents: median(c)!, reports: c.length, scope: 'tour' } : null;
}
