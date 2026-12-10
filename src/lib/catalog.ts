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
