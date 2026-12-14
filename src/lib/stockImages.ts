import 'server-only';
import { admin } from '@/lib/supabase/admin';

/**
 * Photos we don't show as a band's photo: Ticketmaster's genre stand-ins (served from /dam/c/), and anything from Deezer,
 * whose API terms don't allow commercial use or keeping copies. The daily job clears these so a Commons photo can fill in.
 */
export const isStockImage = (u: string | null | undefined) => !!u && (/ticketm\.net\/dam\/c\//i.test(u) || /dzcdn\.net\//i.test(u));

/**
 * Clears stand-in photos from band profiles and show posters: anything from Ticketmaster's genre set,
 * and any photo shared by 3+ different bands (a real band photo belongs to one band).
 * Bands it clears get re-checked, so a Wikimedia Commons photo fills in the next time their page opens.
 */
export async function clearStockImages() {
  const svc = admin();
  const rows: { key: string; image_url: string }[] = [];
  for (let from = 0; from < 30000; from += 1000) {
    const { data, error } = await svc.from('artists').select('key,image_url').not('image_url', 'is', null).range(from, from + 999);
    if (error || !data?.length) break;
    rows.push(...(data as { key: string; image_url: string }[]));
    if (data.length < 1000) break;
  }
  const uses = new Map<string, number>();
  for (const r of rows) uses.set(r.image_url, (uses.get(r.image_url) ?? 0) + 1);
  const bad = new Set([...uses.entries()].filter(([u, n]) => n >= 3 || isStockImage(u)).map(([u]) => u));
  const keys = rows.filter((r) => bad.has(r.image_url)).map((r) => r.key);
  for (let i = 0; i < keys.length; i += 200) await svc.from('artists').update({ image_url: null, checked_at: null }).in('key', keys.slice(i, i + 200));

  // Show posters: Ticketmaster stand-ins, or the same photo on shows by 3+ different headliners.
  const shows: { id: string; poster_url: string; lineup: string[] }[] = [];
  for (let from = 0; from < 30000; from += 1000) {
    const { data, error } = await svc.from('shows').select('id,poster_url,lineup').not('poster_url', 'is', null).eq('source', 'ticketmaster').range(from, from + 999);
    if (error || !data?.length) break;
    shows.push(...(data as typeof shows));
    if (data.length < 1000) break;
  }
  const heads = new Map<string, Set<string>>();
  for (const s of shows) heads.set(s.poster_url, (heads.get(s.poster_url) ?? new Set()).add((s.lineup[0] ?? '').toLowerCase()));
  const badPosters = new Set([...heads.entries()].filter(([u, h]) => h.size >= 3 || isStockImage(u)).map(([u]) => u));
  const ids = shows.filter((s) => badPosters.has(s.poster_url)).map((s) => s.id);
  for (let i = 0; i < ids.length; i += 200) await svc.from('shows').update({ poster_url: null }).in('id', ids.slice(i, i + 200));
  return { bands: keys.length, posters: ids.length };
}
