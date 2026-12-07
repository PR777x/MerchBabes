import 'server-only';
import { db } from '@/lib/supabase/server';
import type { Profile } from '@/lib/types';

export type People = {
  names: Record<string, string>;
  handles: Record<string, string>;
  rep: Record<string, { hero: number; fan: number }>;
  profiles: Record<string, Profile>;
};

/** Display names, handles and reputation for the people on a page. */
export async function people(ids: (string | null | undefined)[]): Promise<People> {
  const out: People = { names: {}, handles: {}, rep: {}, profiles: {} };
  const uniq = [...new Set(ids.filter((x): x is string => !!x))];
  if (!uniq.length) return out;
  const s = await db();
  const [{ data: ps }, { data: rs }] = await Promise.all([
    s.from('profiles').select('id,handle,display_name,avatar_url,bio,home_metro,payouts_ready').in('id', uniq),
    s.from('reputation').select('id,hero_points,fan_points').in('id', uniq),
  ]);
  for (const p of (ps ?? []) as Profile[]) { out.profiles[p.id] = p; out.names[p.id] = p.display_name || `@${p.handle}`; out.handles[p.id] = p.handle; }
  for (const r of (rs ?? []) as { id: string; hero_points: number; fan_points: number }[]) out.rep[r.id] = { hero: r.hero_points, fan: r.fan_points };
  return out;
}
