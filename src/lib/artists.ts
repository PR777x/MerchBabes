import 'server-only';
import { admin } from '@/lib/supabase/admin';

export type Artist = {
  key: string; name: string; slug: string; tm_id: string | null; image_url: string | null; genre: string;
  links: Record<string, string>; bio: string; wiki_url: string | null; fans: number | null;
  upcoming_count: number; followers: number; checked_at: string | null;
};
export const ARTIST_COLS = 'key,name,slug,tm_id,image_url,genre,links,bio,wiki_url,fans,upcoming_count,followers,checked_at';

export { slugify, bandHref } from '@/lib/slug';
import { isStockImage } from '@/lib/stockImages';

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const UA = { 'User-Agent': 'MerchBabes/1.0 (https://merchbabes.com; help@merchbabes.com)', 'Api-User-Agent': 'MerchBabes/1.0 (https://merchbabes.com)' };
const get = async (url: string) => {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(2500), cache: 'no-store' });
  return r.ok ? r.json() : null;
};
const MUSIC = /\b(band|musician|singer|rapper|group|duo|trio|dj|songwriter|composer|producer|vocalist|guitarist|drummer|orchestra|ensemble|comedian|artist)\b/i;

async function fromWikipedia(name: string) {
  const q = new URLSearchParams({ action: 'query', list: 'search', srsearch: `${name} band OR musician OR singer OR rapper`, srlimit: '6', format: 'json' });
  const s = await get(`https://en.wikipedia.org/w/api.php?${q}`);
  const title = ((s?.query?.search ?? []) as { title: string }[]).map((x) => x.title).find((t) => norm(t.replace(/\s*\(.*\)$/, '')) === norm(name));
  if (!title) return null;
  const p = await get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
  if (!p || p.type === 'disambiguation' || !MUSIC.test(`${p.description ?? ''} ${String(p.extract ?? '').slice(0, 240)}`)) return null;
  return { bio: String(p.extract ?? '').slice(0, 1500), url: p.content_urls?.desktop?.page as string | undefined, image: p.thumbnail?.source as string | undefined };
}

async function fromDeezer(name: string) {
  const d = await get(`https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=5`);
  const hit = ((d?.data ?? []) as { name: string; picture_xl?: string; nb_fan?: number }[]).find((x) => norm(x.name) === norm(name));
  return hit ? { image: isStockImage(hit.picture_xl) ? undefined : hit.picture_xl, fans: hit.nb_fan } : null;
}

/**
 * Fills in a band's bio (Wikipedia) and photo/fan count (Deezer) the first time its page is opened,
 * then once a month. Quietly gives up after a few seconds so the page never hangs.
 */
export async function enrichArtist(a: Pick<Artist, 'name' | 'checked_at' | 'bio' | 'image_url'>) {
  if (a.checked_at && Date.now() - new Date(a.checked_at).getTime() < 30 * 864e5) return null;
  try {
    const [w, z] = await Promise.all([fromWikipedia(a.name).catch(() => null), fromDeezer(a.name).catch(() => null)]);
    const image = z?.image || w?.image || null;
    await admin().rpc('set_artist_profile', { p_name: a.name, p_bio: w?.bio ?? '', p_wiki: w?.url ?? null, p_image: image, p_fans: z?.fans ?? null });
    return { bio: w?.bio || a.bio, wiki_url: w?.url ?? null, image_url: (a.image_url && !isStockImage(a.image_url) ? a.image_url : null) || image, fans: z?.fans ?? null };
  } catch { return null; }
}

export const LINK_LABEL: Record<string, string> = { homepage: 'Official site', instagram: 'Instagram', spotify: 'Spotify', youtube: 'YouTube', facebook: 'Facebook', tiktok: 'TikTok' };
