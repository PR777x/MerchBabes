import 'server-only';
import { timingSafeEqual } from 'crypto';
import { admin } from '@/lib/supabase/admin';
import { todayISO } from '@/lib/shows';

/**
 * Pit Log link. Only upcoming show listings cross over: date, lineup, venue, city, tour.
 * Pit Log → here: a show you log there marks you "going" here (creating the show if it isn't listed).
 * Here → Pit Log: tapping "I'm going" adds it to your Pit Log; un-going removes only shows MerchBabes added.
 */
const PITLOG_URL = 'https://us-central1-pit-log.cloudfunctions.net/merchbabes';
const secret = () => process.env.PITLOG_SYNC_SECRET ?? '';
export const pitlogReady = () => secret().length >= 32;

export type Listing = { date: string; endDate?: string; lineup: string[]; venue: string; city: string; tour?: string };

export function authorizedPitlog(req: Request) {
  const m = (req.headers.get('authorization') ?? '').match(/^Bearer (.+)$/);
  if (!m || !pitlogReady()) return false;
  const a = Buffer.from(m[1]), b = Buffer.from(secret());
  return a.length === b.length && timingSafeEqual(a, b);
}

/** One call to Pit Log's server. Returns null on any failure; syncing never blocks the action that caused it. */
export async function callPitlog<T = any>(body: Record<string, unknown>): Promise<T | null> {
  if (!pitlogReady()) return null;
  try {
    const r = await fetch(PITLOG_URL, { method: 'POST', headers: { Authorization: `Bearer ${secret()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(6000), cache: 'no-store' });
    const j = await r.json().catch(() => null);
    return r.ok ? (j as T) : ({ __error: j?.error ?? r.status } as T);
  } catch { return null; }
}

const clip = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const esc = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Finds the listed show this Pit Log entry is, or lists it. Returns the show id, or null if it can't be placed. */
async function placeShow(userId: string, l: Listing) {
  const svc = admin();
  const lineup = (l.lineup ?? []).map((x) => clip(x, 60)).filter(Boolean).slice(0, 12);
  const city = clip(l.city, 60), venue = clip(l.venue, 100), date = clip(l.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !lineup.length) return null;
  const base = city.split(',')[0].trim();
  let q = svc.from('shows').select('id,venue,lineup_key').eq('starts_on', date).neq('status', 'removed').limit(40);
  if (base) q = q.ilike('city', `${esc(base)}%`);
  const { data } = await q;
  const head = `|${lineup[0].toLowerCase()}|`;
  const hit = (data ?? []).find((s: any) => venue && s.venue.toLowerCase() === venue.toLowerCase())
    ?? (data ?? []).find((s: any) => String(s.lineup_key ?? '').includes(head));
  if (hit) return hit.id as string;
  if (city.length < 2) return null;
  const ends = l.endDate && /^\d{4}-\d{2}-\d{2}$/.test(l.endDate) && l.endDate > date ? l.endDate : null;
  const { data: made } = await svc.from('shows').insert({
    created_by: userId, kind: ends ? 'festival' : 'concert', name: clip(l.tour, 100) || lineup.slice(0, 2).join(' & ').slice(0, 100),
    lineup, starts_on: date, ends_on: ends, venue: venue || 'Venue TBA', city,
  }).select('id').single();
  return (made?.id as string) ?? null;
}

/** A past show from Pit Log: kept as history on the profile, never as a listing on the Shows page. */
async function savePast(userId: string, pitlogShowId: string, l: Listing) {
  const date = clip(l.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const svc = admin();
  const { error } = await svc.from('attended').upsert({
    user_id: userId, pitlog_show_id: pitlogShowId, date, end_date: l.endDate && /^\d{4}-\d{2}-\d{2}$/.test(l.endDate) && l.endDate > date ? l.endDate : null,
    lineup: (l.lineup ?? []).map((x) => clip(x, 60)).filter(Boolean).slice(0, 12), venue: clip(l.venue, 100), city: clip(l.city, 60), tour: clip(l.tour, 100),
  });
  return !error;
}

/** A Pit Log show was added or changed: past ones go to the history, upcoming ones mark this person going. */
export async function applyPitlogUpsert(userId: string, pitlogShowId: string, l: Listing) {
  if ((l.endDate || l.date) < todayISO()) {
    await savePast(userId, pitlogShowId, l);
    return null;
  }
  await admin().from('attended').delete().eq('user_id', userId).eq('pitlog_show_id', pitlogShowId); // date moved into the future
  const svc = admin();
  const showId = await placeShow(userId, l);
  if (!showId) return null;
  const { data: old } = await svc.from('pitlog_shows').select('show_id').eq('user_id', userId).eq('pitlog_show_id', pitlogShowId).maybeSingle();
  if (old && old.show_id !== showId) await svc.from('show_going').delete().eq('user_id', userId).eq('show_id', old.show_id);
  await svc.from('pitlog_shows').upsert({ user_id: userId, pitlog_show_id: pitlogShowId, show_id: showId });
  await svc.from('show_going').upsert({ show_id: showId, user_id: userId }, { onConflict: 'show_id,user_id', ignoreDuplicates: true });
  return showId;
}

/** A Pit Log show was deleted (or became a "maybe"): drop the "going" it created here. */
export async function applyPitlogRemove(userId: string, pitlogShowId: string) {
  const svc = admin();
  await svc.from('attended').delete().eq('user_id', userId).eq('pitlog_show_id', pitlogShowId);
  const { data: m } = await svc.from('pitlog_shows').select('show_id').eq('user_id', userId).eq('pitlog_show_id', pitlogShowId).maybeSingle();
  if (!m) return;
  await svc.from('show_going').delete().eq('user_id', userId).eq('show_id', m.show_id);
  await svc.from('pitlog_shows').delete().eq('user_id', userId).eq('pitlog_show_id', pitlogShowId);
}

async function linkOf(userId: string) {
  const { data } = await admin().from('pitlog_links').select('pitlog_uid').eq('user_id', userId).maybeSingle();
  return (data?.pitlog_uid as string | undefined) ?? null;
}

/** "I'm going" here: add it to Pit Log too, and remember which Pit Log show it became. */
export async function pushGoingToPitlog(userId: string, showId: string) {
  const uid = await linkOf(userId);
  if (!uid) return;
  const svc = admin();
  const { data: s } = await svc.from('shows').select('name,lineup,starts_on,ends_on,venue,city').eq('id', showId).maybeSingle();
  if (!s || (s.ends_on ?? s.starts_on) < todayISO()) return;
  const r = await callPitlog<{ id?: string }>({ op: 'upsert', pitlog_uid: uid, mb_show_id: showId,
    show: { date: s.starts_on, endDate: s.ends_on ?? '', lineup: s.lineup?.length ? s.lineup : [s.name], venue: s.venue, city: s.city, tour: s.name } });
  if (r?.id) await svc.from('pitlog_shows').upsert({ user_id: userId, pitlog_show_id: r.id, show_id: showId });
}

/** Not going any more: Pit Log removes it only if MerchBabes added it there. */
export async function pushNotGoingToPitlog(userId: string, showId: string) {
  const uid = await linkOf(userId);
  if (!uid) return;
  await callPitlog({ op: 'remove', pitlog_uid: uid, mb_show_id: showId });
  await admin().from('pitlog_shows').delete().eq('user_id', userId).eq('show_id', showId);
}

/** After linking: bring Pit Log's upcoming shows here, and send upcoming "going" shows from here to Pit Log. */
export async function backfill(userId: string, pitlogUid: string) {
  let pulled = 0, pushed = 0, past = 0;
  const list = await callPitlog<{ shows?: (Listing & { id: string })[] }>({ op: 'list', pitlog_uid: pitlogUid });
  const t = todayISO(), all = list?.shows ?? [];
  for (const s of all.filter((x) => (x.endDate || x.date) >= t).slice(0, 200)) if (await applyPitlogUpsert(userId, s.id, s)) pulled++;
  for (const s of all.filter((x) => (x.endDate || x.date) < t).slice(0, 1500)) if (await savePast(userId, s.id, s)) past++;
  const { data: mine } = await admin().from('show_going').select('show_id').eq('user_id', userId);
  const { data: mapped } = await admin().from('pitlog_shows').select('show_id').eq('user_id', userId);
  const done = new Set((mapped ?? []).map((m: any) => m.show_id));
  for (const g of (mine ?? []).filter((g: any) => !done.has(g.show_id)).slice(0, 200)) { await pushGoingToPitlog(userId, g.show_id); pushed++; }
  return { pulled, pushed, past };
}
