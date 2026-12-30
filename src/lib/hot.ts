import 'server-only';
import { allOf } from '@/lib/board';
import { HOME_CITY, noJazz } from '@/lib/region';
import { sameShow } from '@/lib/sameShow';
import { SHOW_COLS, todayISO, type Show } from '@/lib/shows';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = { from: (t: string) => any };
/** `followed`: here only because someone follows this band; nobody has posted or said they're going yet. */
export type HotShow = Show & { wants: number; drops: number; followed: string | null };

/**
 * Upcoming shows fans here care about, best first: ones with wants, drops or people going, then the next dates of bands
 * people follow, one per band. `allUS` drops the home-states limit. Copies of one show take one place.
 */
export async function hotShows(s: Db, max: number, allUS = false): Promise<HotShow[]> {
  const t = todayISO(), live = `starts_on.gte.${t},ends_on.gte.${t}`;
  const base = () => s.from('shows').select(SHOW_COLS).eq('status', 'listed').or(allUS ? live : allOf(live, HOME_CITY));
  const [w, d, going, bands] = await Promise.all([
    s.from('wants').select('show_id').eq('status', 'open').not('show_id', 'is', null).or(`show_date.is.null,show_date.gte.${t}`).order('created_at', { ascending: false }).limit(1000),
    s.from('drops').select('show_id').eq('status', 'available').not('show_id', 'is', null).order('created_at', { ascending: false }).limit(1000),
    base().gt('going_count', 0).order('going_count', { ascending: false }).order('starts_on').limit(60),
    s.from('artists').select('key').gt('followers', 0).order('followers', { ascending: false }).order('upcoming_count', { ascending: false }).limit(40),
  ]);
  const tally = (rows: { show_id: string }[] | null) => (rows ?? []).reduce((m, r) => m.set(r.show_id, (m.get(r.show_id) ?? 0) + 1), new Map<string, number>());
  const wants = tally(w.data), drops = tally(d.data);
  const listed = [...new Set([...wants.keys(), ...drops.keys()])].slice(0, 200);
  const keys = ((bands.data ?? []) as { key: string }[]).map((a) => a.key).filter((k) => !/["\\]/.test(k));
  const [tied, followed] = await Promise.all([
    listed.length ? base().in('id', listed).limit(200) : { data: [] },
    // A "_" or "*" in a name would match anything in its place, so those bands' names are matched a little loosely; harmless here.
    keys.length ? noJazz(s.from('shows').select(SHOW_COLS).eq('status', 'listed').or(allOf(live, allUS ? null : HOME_CITY, keys.map((k) => `lineup_key.like."*|${k}|*"`).join(',')))).order('starts_on').limit(200) : { data: [] },
  ]);
  const score = (e: Show) => (wants.get(e.id) ?? 0) + (drops.get(e.id) ?? 0) + e.going_count;
  const byDate = (a: Show, b: Show) => a.starts_on.localeCompare(b.starts_on);
  const all = new Map<string, Show>([...(tied.data ?? []), ...(going.data ?? []), ...(followed.data ?? [])].map((e: Show) => [e.id, e]));
  const ranked = [...all.values()].sort((a, b) => score(b) - score(a) || byDate(a, b));
  const night = (e: Show) => ({ name: e.name, lineup: e.lineup, date: e.starts_on, time: e.doors, venue: e.venue, city: e.city, address: e.address });
  const out: HotShow[] = [], shown = new Set<string>();
  for (const e of ranked) {
    if (out.length >= max) break;
    const band = score(e) ? null : e.lineup.find((a) => keys.includes(a.toLowerCase())) ?? e.lineup[0] ?? e.name;
    if ((band && shown.has(band.toLowerCase())) || out.some((x) => sameShow(night(x), night(e)))) continue;
    for (const a of e.lineup) shown.add(a.toLowerCase());
    out.push({ ...e, wants: wants.get(e.id) ?? 0, drops: drops.get(e.id) ?? 0, followed: band });
  }
  return out;
}
