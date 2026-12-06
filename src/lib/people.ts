import 'server-only';
import { db } from '@/lib/supabase/server';
import type { Profile } from '@/lib/types';

/** Display names and reputation for the people on a page. */
export async function people(ids: (string | null | undefined)[]) {
  const uniq = [...new Set(ids.filter((x): x is string => !!x))];
  if (!uniq.length) return { names: {} as Record<string, string>, rep: {} as Record<string, { hero: number; fan: number }>, profiles: {} as Record<string, Profile> };
  const s = await db();
  const [{ data: ps }, { data: rs }] = await Promise.all([
    s.from('profiles').select('id,handle,display_name,avatar_url,bio,home_metro,payouts_ready').in('id', uniq),
    s.from('reputation').select('id,hero_points,fan_points').in('id', uniq),
  ]);
  const profiles: Record<string, Profile> = {}, names: Record<string, string> = {}, rep: Record<string, { hero: number; fan: number }> = {};
  for (const p of (ps ?? []) as Profile[]) { profiles[p.id] = p; names[p.id] = p.display_name || `@${p.handle}`; }
  for (const r of (rs ?? []) as { id: string; hero_points: number; fan_points: number }[]) rep[r.id] = { hero: r.hero_points, fan: r.fan_points };
  return { names, rep, profiles };
}
