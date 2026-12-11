import 'server-only';
import { admin } from '@/lib/supabase/admin';
import { scamFlags } from '@/lib/scam';
import { isDefaultHandle } from '@/lib/format';

type Svc = ReturnType<typeof admin>;
const DAY = 864e5;
export const etDay = (ms = Date.now()) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

/** Pages through a table (1,000 rows at a time) up to `max` rows. Returns [] if the table doesn't exist yet. */
export async function every<T>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>, max = 20000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error || !Array.isArray(data) || !data.length) break;
    out.push(...(data as T[]));
    if (data.length < 1000) break;
  }
  return out;
}

export async function handledSet(svc: Svc) {
  const rows = await every<{ key: string }>((a, b) => svc.from('admin_handled').select('key').range(a, b), 5000);
  return new Set(rows.map((r) => r.key));
}

/* ===================== People ===================== */
export type Person = {
  id: string; handle: string; name: string; avatar: string | null; metro: string; joined: string; banned: boolean; isAdmin: boolean; unfinished: boolean;
  last: string | null; days30: number; views30: number; screens: Record<string, number>;
  wants: number; drops: number; offers: number; claims: number; dealsHero: number; dealsFan: number; done: number; live: number;
  push: boolean; pitlog: boolean; digestOff: boolean; followers: number; searches: number; reports: number;
};

export async function loadPeople(svc: Svc): Promise<Person[]> {
  const since30 = etDay(Date.now() - 29 * DAY);
  const [profiles, screens, wants, drops, offers, claims, orders, subs, links, follows, searches, reports] = await Promise.all([
    every<any>((a, b) => svc.from('profiles').select('id,handle,display_name,avatar_url,home_metro,created_at,banned,is_admin,email_digest').order('created_at', { ascending: false }).range(a, b)),
    every<{ user_id: string; day: string; path: string; views: number }>((a, b) => svc.from('user_screens').select('user_id,day,path,views').gte('day', since30).range(a, b), 100000),
    every<{ owner_id: string }>((a, b) => svc.from('wants').select('owner_id').range(a, b), 50000),
    every<{ hero_id: string }>((a, b) => svc.from('drops').select('hero_id').range(a, b), 50000),
    every<{ hero_id: string }>((a, b) => svc.from('offers').select('hero_id').range(a, b), 50000),
    every<{ fan_id: string }>((a, b) => svc.from('claims').select('fan_id').range(a, b), 50000),
    every<{ buyer_id: string; seller_id: string; status: string }>((a, b) => svc.from('orders').select('buyer_id,seller_id,status').range(a, b), 50000),
    every<{ user_id: string }>((a, b) => svc.from('push_subs').select('user_id').range(a, b), 50000),
    every<{ user_id: string }>((a, b) => svc.from('pitlog_links').select('user_id').range(a, b), 50000),
    every<{ followee: string }>((a, b) => svc.from('user_follows').select('followee').range(a, b), 100000),
    every<{ user_id: string }>((a, b) => svc.from('saved_searches').select('user_id').range(a, b), 50000),
    every<{ target_id: string }>((a, b) => svc.from('reports').select('target_id').eq('target_kind', 'user').range(a, b), 20000),
  ]);
  const tally = <T,>(rows: T[], key: (r: T) => string | null | undefined) => { const m = new Map<string, number>(); for (const r of rows) { const k = key(r); if (k) m.set(k, (m.get(k) ?? 0) + 1); } return m; };
  const W = tally(wants, (r) => r.owner_id), D = tally(drops, (r) => r.hero_id), O = tally(offers, (r) => r.hero_id), C = tally(claims, (r) => r.fan_id);
  const H = tally(orders, (r) => r.seller_id), F = tally(orders, (r) => r.buyer_id);
  const done = new Map<string, number>(), live = new Map<string, number>();
  for (const o of orders) for (const id of [o.buyer_id, o.seller_id]) {
    if (o.status === 'released') done.set(id, (done.get(id) ?? 0) + 1);
    else if (!['cancelled', 'refunded', 'disputed'].includes(o.status)) live.set(id, (live.get(id) ?? 0) + 1);
  }
  const P = new Set(subs.map((s) => s.user_id)), L = new Set(links.map((l) => l.user_id));
  const FO = tally(follows, (r) => r.followee), S = tally(searches, (r) => r.user_id), R = tally(reports, (r) => r.target_id);
  const act = new Map<string, { last: string; days: Set<string>; views: number; screens: Record<string, number> }>();
  for (const s of screens) {
    const a = act.get(s.user_id) ?? { last: '', days: new Set<string>(), views: 0, screens: {} };
    if (s.day > a.last) a.last = s.day;
    a.days.add(s.day); a.views += s.views; a.screens[s.path] = (a.screens[s.path] ?? 0) + s.views;
    act.set(s.user_id, a);
  }
  return profiles.map((p) => {
    const a = act.get(p.id);
    return {
      id: p.id, handle: p.handle, name: p.display_name || `@${p.handle}`, avatar: p.avatar_url, metro: p.home_metro || '', joined: p.created_at, banned: !!p.banned, isAdmin: !!p.is_admin,
      unfinished: isDefaultHandle(p.handle), last: a?.last ?? null, days30: a?.days.size ?? 0, views30: a?.views ?? 0, screens: a?.screens ?? {},
      wants: W.get(p.id) ?? 0, drops: D.get(p.id) ?? 0, offers: O.get(p.id) ?? 0, claims: C.get(p.id) ?? 0, dealsHero: H.get(p.id) ?? 0, dealsFan: F.get(p.id) ?? 0,
      done: done.get(p.id) ?? 0, live: live.get(p.id) ?? 0, push: P.has(p.id), pitlog: L.has(p.id), digestOff: p.email_digest === false,
      followers: FO.get(p.id) ?? 0, searches: S.get(p.id) ?? 0, reports: R.get(p.id) ?? 0,
    };
  });
}

/* ===================== Deals ===================== */
export type Deal = { id: string; title: string; buyer_id: string; seller_id: string; status: string; mode: string; item_cents: number; created_at: string; updated_at: string; show_date: string | null; stale: string | null };

/** Every deal, with the show date (via its want or drop) and why it looks stalled, if it does. */
export async function loadDeals(svc: Svc): Promise<Deal[]> {
  const orders = await every<any>((a, b) => svc.from('orders').select('id,title,buyer_id,seller_id,status,mode,item_cents,created_at,updated_at,want_id,drop_id').order('created_at', { ascending: false }).range(a, b), 20000);
  const wIds = [...new Set(orders.map((o) => o.want_id).filter(Boolean))], dIds = [...new Set(orders.map((o) => o.drop_id).filter(Boolean))];
  const dates = new Map<string, string | null>();
  for (let i = 0; i < wIds.length; i += 300) { const { data } = await svc.from('wants').select('id,show_date').in('id', wIds.slice(i, i + 300)); for (const w of data ?? []) dates.set(w.id, w.show_date); }
  for (let i = 0; i < dIds.length; i += 300) { const { data } = await svc.from('drops').select('id,show_date').in('id', dIds.slice(i, i + 300)); for (const d of data ?? []) dates.set(d.id, d.show_date); }
  const today = etDay(), now = Date.now();
  return orders.map((o) => {
    const show = dates.get(o.want_id ?? o.drop_id) ?? null, age = (now - new Date(o.updated_at).getTime()) / DAY;
    let stale: string | null = null;
    if (o.status === 'awaiting_handoff' && show && show < etDay(now - 2 * DAY)) stale = `Show was ${show}; still not handed over`;
    else if (o.status === 'awaiting_handoff' && !show && age > 14) stale = `No movement in ${Math.floor(age)} days`;
    else if (o.status === 'handed_off' && age > 3) stale = `Handed over ${Math.floor(age)} days ago; fan hasn’t confirmed`;
    return { id: o.id, title: o.title, buyer_id: o.buyer_id, seller_id: o.seller_id, status: o.status, mode: o.mode, item_cents: o.item_cents, created_at: o.created_at, updated_at: o.updated_at, show_date: show, stale };
  }).map((d) => (d.show_date && d.show_date > today && d.stale ? { ...d, stale: null } : d));
}

/* ===================== Attention signals ===================== */
export type ScamHit = { id: string; thread_kind: string; thread_id: string; author_id: string; body: string; created_at: string; why: string[] };

export async function scamMessages(svc: Svc): Promise<ScamHit[]> {
  const { data } = await svc.from('messages').select('id,thread_kind,thread_id,author_id,body,created_at').gte('created_at', new Date(Date.now() - 7 * DAY).toISOString()).order('created_at', { ascending: false }).limit(3000);
  return ((data ?? []) as Omit<ScamHit, 'why'>[]).map((m) => ({ ...m, why: scamFlags(m.body) })).filter((m) => m.why.length);
}

export type ErrGroup = { key: string; msg: string; n: number; people: number; who: string[]; paths: [string, number][]; ua: [string, number][]; builds: [string, number][]; first: string; last: string; stack: string; handled: boolean };

const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

export async function errorGroups(svc: Svc, handled: Set<string>): Promise<ErrGroup[]> {
  const rows = await every<{ at: string; user_id: string | null; path: string; msg: string; stack: string; ua: string; build: string }>((a, b) => svc.from('app_errors').select('at,user_id,path,msg,stack,ua,build').gte('at', new Date(Date.now() - 7 * DAY).toISOString()).order('at', { ascending: false }).range(a, b), 5000);
  const ids = [...new Set(rows.map((r) => r.user_id).filter(Boolean))] as string[];
  const { data: ps } = ids.length ? await svc.from('profiles').select('id,handle').in('id', ids.slice(0, 500)) : { data: [] };
  const handle = new Map(((ps ?? []) as { id: string; handle: string }[]).map((p) => [p.id, p.handle]));
  const g = new Map<string, { rows: typeof rows }>();
  for (const r of rows) { const k = r.msg.replace(/\d{3,}/g, '#').slice(0, 160); g.set(k, { rows: [...(g.get(k)?.rows ?? []), r] }); }
  return [...g.entries()].map(([msg, { rows: rs }]) => {
    const cnt = (f: (r: (typeof rs)[number]) => string) => { const m = new Map<string, number>(); for (const r of rs) { const k = f(r) || '?'; m.set(k, (m.get(k) ?? 0) + 1); } return top(m); };
    const people = new Set(rs.map((r) => r.user_id).filter(Boolean));
    const key = `err:${hash(msg)}`;
    return { key, msg: rs[0].msg, n: rs.length, people: people.size, who: [...people].map((id) => handle.get(id!) ?? '?').slice(0, 10), paths: cnt((r) => r.path), ua: cnt((r) => r.ua), builds: cnt((r) => r.build),
      first: rs[rs.length - 1].at, last: rs[0].at, stack: rs.find((r) => r.stack)?.stack ?? '', handled: handled.has(key) };
  }).sort((a, b) => Number(a.handled) - Number(b.handled) || b.last.localeCompare(a.last));
}

/** What a common error usually means, in plain words. */
export function errHint(msg: string) {
  if (/Page crashed.*digest/i.test(msg)) return 'A page failed on the server. The digest id matches a line in Firebase → App Hosting → Logs with the real error.';
  if (/ChunkLoadError|Loading chunk|dynamically imported module/i.test(msg)) return 'Their browser had an old version open while a new one deployed. Usually fixes itself on reload.';
  if (/Hydration|did not match|Minified React error #4(18|19|23|25)/i.test(msg)) return 'The page looked different in the browser than on the server (often a date or time). Usually harmless.';
  if (/is not defined|Cannot read properties of (undefined|null)|undefined is not an object/i.test(msg)) return 'A bug in our code: something was missing that the page expected. Worth sending me.';
  if (/quota|storage|localStorage/i.test(msg)) return 'Browser storage was full or blocked (private mode). Harmless for the site.';
  if (/serviceWorker|PushManager|Notification/i.test(msg)) return 'Phone alerts setup failed on that browser. Often a blocked permission.';
  return 'Not one I recognize. Tap for details and send it to me if it keeps happening.';
}

/** Open wants for a show in the next 3 days with no offers yet: fans likely to go unhelped. */
export async function unmatchedWants(svc: Svc) {
  const today = etDay(), soon = etDay(Date.now() + 3 * DAY);
  const { data } = await svc.from('wants').select('id,artist,item,show_name,show_date,owner_id').eq('status', 'open').gte('show_date', today).lte('show_date', soon).order('show_date').limit(100);
  const list = (data ?? []) as { id: string; artist: string; item: string; show_name: string; show_date: string; owner_id: string }[];
  if (!list.length) return list;
  const { data: offs } = await svc.from('offers').select('want_id').in('want_id', list.map((w) => w.id)).in('status', ['pending', 'accepted']);
  const has = new Set((offs ?? []).map((o: { want_id: string }) => o.want_id));
  return list.filter((w) => !has.has(w.id));
}
