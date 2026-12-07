import type { MetadataRoute } from 'next';
import { publicDb } from '@/lib/supabase/public';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';

/** Lets Google find open listings and artist pages. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = env.siteUrl, s = publicDb();
  const [{ data: wants }, { data: drops }, { data: shows }] = await Promise.all([
    s.from('wants').select('id,artist,created_at').eq('status', 'open').order('created_at', { ascending: false }).limit(500),
    s.from('drops').select('id,artist,created_at').eq('status', 'available').order('created_at', { ascending: false }).limit(500),
    s.from('shows').select('id,created_at').eq('status', 'listed').order('starts_on', { ascending: false }).limit(500),
  ]);
  const artists = new Set<string>();
  for (const x of [...(wants ?? []), ...(drops ?? [])]) artists.add(x.artist.toLowerCase().replace(/\s+/g, '-'));
  return [
    { url: base, changeFrequency: 'hourly', priority: 1 },
    { url: `${base}/?tab=drops`, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${base}/shows`, changeFrequency: 'daily', priority: 0.8 },
    ...(shows ?? []).map((e: { id: string; created_at: string }) => ({ url: `${base}/shows/${e.id}`, lastModified: e.created_at, priority: 0.6 })),
    ...[...artists].map((a) => ({ url: `${base}/shop/${encodeURIComponent(a)}`, changeFrequency: 'daily' as const, priority: 0.7 })),
    ...(wants ?? []).map((w: { id: string; created_at: string }) => ({ url: `${base}/wants/${w.id}`, lastModified: w.created_at, priority: 0.6 })),
    ...(drops ?? []).map((d: { id: string; created_at: string }) => ({ url: `${base}/drops/${d.id}`, lastModified: d.created_at, priority: 0.6 })),
    ...['rules', 'terms', 'privacy', 'reputation'].map((p) => ({ url: `${base}/${p}`, changeFrequency: 'monthly' as const, priority: 0.3 })),
  ];
}
