import 'server-only';
import { db } from '@/lib/supabase/server';

export type Trust = { deals: number; hero_deals: number; hero_misses: number; reply_mins: number | null; shows: number; since: string };

/** Trust numbers for the people on a page: deals done, how reliably they finish as a hero, reply time, shows logged. */
export async function trustFor(ids: (string | null | undefined)[]): Promise<Record<string, Trust>> {
  const uniq = [...new Set(ids.filter((x): x is string => !!x))].slice(0, 100);
  if (!uniq.length) return {};
  const { data, error } = await (await db()).rpc('trust_stats', { p_ids: uniq });
  if (error) return {}; // before SQL 0013, pages simply skip the trust line
  return Object.fromEntries(((data ?? []) as (Trust & { id: string })[]).map(({ id, ...t }) => [id, t]));
}

export function replyLabel(mins: number | null) {
  if (mins == null) return null;
  if (mins < 60) return 'replies within an hour';
  if (mins < 60 * 6) return 'replies within a few hours';
  if (mins < 60 * 24) return 'replies within a day';
  return 'slow to reply';
}

/** Completion rate as a hero, shown once there are at least 3 finished or failed deals to judge from. */
export function heroRate(t: Trust) {
  const n = t.hero_deals + t.hero_misses;
  return n >= 3 ? Math.round((t.hero_deals / n) * 100) : null;
}
