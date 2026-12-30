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
export async function callPitlog<T = any>(body: Record<string, unknown>, timeoutMs = 6000): Promise<T | null> {
  if (!pitlogReady()) return null;
  try {
    const r = await fetch(PITLOG_URL, { method: 'POST', headers: { Authorization: `Bearer ${secret()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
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

const pastRow = (userId: string, pitlogShowId: string, l: Listing) => {
  const date = clip(l.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !pitlogShowId) return null;
  return {
    user_id: userId, pitlog_show_id: clip(pitlogShowId, 128), date, end_date: l.endDate && /^\d{4}-\d{2}-\d{2}$/.test(l.endDate) && l.endDate > date ? l.endDate : null,
    lineup: (l.lineup ?? []).map((x) => clip(x, 60)).filter(Boolean).slice(0, 12), venue: clip(l.venue, 100), city: clip(l.city, 60), tour: clip(l.tour, 100),
  };
};

/** A past show from Pit Log: kept as history on the profile, never as a listing on the Shows page. */
async function savePast(userId: string, pitlogShowId: string, l: Listing) {
  const row = pastRow(userId, pitlogShowId, l);
  if (!row) return false;
  const { error } = await admin().from('attended').upsert(row);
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
  const { data: s } = await svc.from('shows').select('name,lineup,starts_on,ends_on,venue,city').eq('id', showId).neq('status', 'removed').maybeSingle();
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
  // Pit Log may know this show by the id of a page that was joined to it. (No such column before SQL 0021: nothing to do.)
  const { data: copies } = await admin().from('shows').select('id').eq('merged_into', showId).limit(5);
  for (const c of copies ?? []) await callPitlog({ op: 'remove', pitlog_uid: uid, mb_show_id: c.id });
  await admin().from('pitlog_shows').delete().eq('user_id', userId).eq('show_id', showId);
}

export type Skipped = { maybe: number; family: number; noBand: number; noDate: number };
export type SyncResult = { ok: boolean; pulled: number; pushed: number; past: number; total: number; skipped: Skipped | null };

/** After linking (or "Sync everything again"): bring every Pit Log show here, and send upcoming "going" shows from here to Pit Log. */
export async function backfill(userId: string, pitlogUid: string): Promise<SyncResult> {
  let pulled = 0, pushed = 0, past = 0;
  type ListRes = { shows?: (Listing & { id: string })[]; total?: number; skipped?: Skipped; __error?: unknown };
  // A big log on a cold Pit Log server can take a while: give it 25s, and one more try.
  let list = await callPitlog<ListRes>({ op: 'list', pitlog_uid: pitlogUid }, 25000);
  if (!list?.shows) list = await callPitlog<ListRes>({ op: 'list', pitlog_uid: pitlogUid }, 25000);
  if (!list?.shows) return { ok: false, pulled, pushed, past, total: 0, skipped: null };
  const t = todayISO(), all = list.shows;
  const svc = admin();

  // Past shows: saved in bulk, and history rows for shows since deleted in Pit Log are dropped.
  const rows = all.filter((x) => (x.endDate || x.date) < t).map((x) => pastRow(userId, x.id, x)).filter((r): r is NonNullable<typeof r> => !!r);
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await svc.from('attended').upsert(rows.slice(i, i + 500));
    if (!error) past += Math.min(500, rows.length - i);
  }
  const keep = new Set(rows.map((r) => r.pitlog_show_id));
  const { data: had } = await svc.from('attended').select('pitlog_show_id').eq('user_id', userId).limit(5000);
  const gone = (had ?? []).map((h: { pitlog_show_id: string }) => h.pitlog_show_id).filter((id) => !keep.has(id));
  for (let i = 0; i < gone.length; i += 200) await svc.from('attended').delete().eq('user_id', userId).in('pitlog_show_id', gone.slice(i, i + 200));

  for (const s of all.filter((x) => (x.endDate || x.date) >= t).slice(0, 200)) if (await applyPitlogUpsert(userId, s.id, s)) pulled++;
  const { data: mine } = await svc.from('show_going').select('show_id').eq('user_id', userId);
  const { data: mapped } = await svc.from('pitlog_shows').select('show_id').eq('user_id', userId);
  const done = new Set((mapped ?? []).map((m: any) => m.show_id));
  for (const g of (mine ?? []).filter((g: any) => !done.has(g.show_id)).slice(0, 200)) { await pushGoingToPitlog(userId, g.show_id); pushed++; }
  return { ok: true, pulled, pushed, past, total: list.total ?? all.length, skipped: list.skipped ?? null };
}

/** Plain-English summary of a sync, including what was left out and why. */
export function syncMessage(r: SyncResult, linked = false) {
  if (!r.ok) return `${linked ? 'Linked, but ' : ''}Pit Log took too long to send your shows. Tap “Sync everything again” in a minute.`;
  const sk = r.skipped, notes: string[] = [];
  if (sk?.family) notes.push(`${sk.family} Crew Family show${sk.family === 1 ? '' : 's'} waiting on “Are these yours too?” in Pit Log (answer Yes and they come over by themselves)`);
  if (sk?.maybe) notes.push(`${sk.maybe} “maybe” show${sk.maybe === 1 ? '' : 's'}`);
  if (sk?.noBand) notes.push(`${sk.noBand} with no band listed`);
  return `${linked ? 'Linked to Pit Log. ' : ''}${r.past} past and ${r.pulled} upcoming show${r.past + r.pulled === 1 ? '' : 's'} brought over from ${r.total} in your Pit Log${r.pushed ? `, ${r.pushed} sent to Pit Log` : ''}.${notes.length ? ` Left out: ${notes.join('; ')}.` : ''}`;
}
