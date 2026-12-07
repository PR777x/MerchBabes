import { publicDb } from '@/lib/supabase/public';
import { cleanSearch, liveDateFilter } from '@/lib/board';
import { env } from '@/lib/env';

export const revalidate = 300; // cache for 5 minutes

/**
 * Public read-only feed for Pit Log and other sites:
 *   GET /api/public/artist?name=Ghost  ->  { artist, open_wants, available_drops, url }
 */
export async function GET(req: Request) {
  const name = cleanSearch(new URL(req.url).searchParams.get('name') ?? '');
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };
  if (!name) return Response.json({ error: 'Pass ?name=ARTIST' }, { status: 400, headers });
  const s = publicDb();
  const [{ count: wants }, { count: drops }] = await Promise.all([
    s.from('wants').select('id', { count: 'exact', head: true }).eq('status', 'open').ilike('artist', `%${name}%`).or(liveDateFilter(null)),
    s.from('drops').select('id', { count: 'exact', head: true }).eq('status', 'available').ilike('artist', `%${name}%`),
  ]);
  return Response.json({ artist: name, open_wants: wants ?? 0, available_drops: drops ?? 0, url: `${env.siteUrl}/shop/${encodeURIComponent(name.toLowerCase().replace(/\s+/g, '-'))}` }, { headers });
}
