export const KINDS: Record<string, string> = {
  concert: 'Concert', con: 'Con', festival: 'Festival', signing: 'Signing', premiere: 'Premiere',
  meet_greet: 'Meet & greet', sports: 'Sports', other: 'Other',
};

export type Show = {
  id: string; created_by: string | null; kind: string; name: string; lineup: string[]; starts_on: string; ends_on: string | null;
  doors: string; venue: string; address: string; city: string; notes: string; poster_url: string | null;
  status: 'listed' | 'cancelled' | 'removed'; going_count: number; created_at: string;
  source?: 'user' | 'ticketmaster'; ticket_url?: string | null; status_note?: string;
};

export const SHOW_COLS = 'id,created_by,kind,name,lineup,starts_on,ends_on,doors,venue,address,city,notes,poster_url,status,going_count,created_at,source,ticket_url,status_note';

/** Today in US Eastern time as YYYY-MM-DD, so a show stays "upcoming" through its own evening. */
export function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const d = (iso: string) => { const [y, m, dd] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd)); };
export const monthShort = (iso: string) => d(iso).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase();
export const dayNum = (iso: string) => d(iso).getUTCDate();
export const weekday = (iso: string) => d(iso).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).toUpperCase();

export function dateRange(s: Pick<Show, 'starts_on' | 'ends_on'>) {
  const f = (iso: string, withYear: boolean) => d(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
  const thisYear = String(new Date().getUTCFullYear());
  const yr = !s.starts_on.startsWith(thisYear);
  if (!s.ends_on || s.ends_on === s.starts_on) return f(s.starts_on, yr);
  return `${f(s.starts_on, false)} – ${f(s.ends_on, yr || !s.ends_on.startsWith(thisYear))}`;
}

/** "doors 7:00 PM" for fan-listed shows; Ticketmaster gives the start time instead. */
export const timeLabel = (s: Pick<Show, 'doors' | 'source'>) => (s.doors ? `${s.source === 'ticketmaster' ? 'starts' : 'doors'} ${doorsLabel(s.doors)}` : '');

export const doorsLabel = (t: string) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

export const isPast = (s: Pick<Show, 'starts_on' | 'ends_on'>) => (s.ends_on ?? s.starts_on) < todayISO();
export const showLabel = (s: Pick<Show, 'name' | 'city' | 'starts_on' | 'ends_on'>) => `${s.name} · ${s.city} · ${dateRange(s)}`;

/** Splits "Sleep Token, Bilmuri" into a clean, de-duplicated lineup. */
export function parseLineup(raw: string) {
  const seen = new Set<string>();
  return raw.split(/[,\n]/).map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 60)).filter((x) => {
    const k = x.toLowerCase();
    if (!x || seen.has(k)) return false;
    seen.add(k); return true;
  }).slice(0, 20);
}

/** Upcoming listed shows for the want/drop show picker (plus one specific show, e.g. the one being edited). */
export async function pickableShows(s: any, includeId?: string | null) {
  const t = todayISO();
  const { data, error } = await s.from('shows').select('id,name,lineup,starts_on,ends_on,venue,city').eq('status', 'listed')
    .or(`starts_on.gte.${t},ends_on.gte.${t}`).order('starts_on').limit(300);
  if (error) return [];
  const rows = (data ?? []) as Pick<Show, 'id' | 'name' | 'lineup' | 'starts_on' | 'ends_on' | 'venue' | 'city'>[];
  if (includeId && /^[0-9a-f-]{36}$/.test(includeId) && !rows.some((r) => r.id === includeId)) {
    const { data: one } = await s.from('shows').select('id,name,lineup,starts_on,ends_on,venue,city').eq('id', includeId).neq('status', 'removed').maybeSingle();
    if (one) rows.unshift(one);
  }
  return rows.map((r) => ({
    id: r.id, label: `${r.name} · ${r.venue}, ${r.city} · ${dateRange(r)}`,
    search: [r.name, r.lineup.join(' '), r.venue, r.city, r.starts_on].join(' ').toLowerCase(),
  }));
}

/** The page a copy of a show was joined to, for old links to the copy. Null for anything else, and before SQL 0021 is pasted. */
export async function mergedInto(s: { rpc: (fn: string, args: Record<string, unknown>) => any }, id: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data, error } = await s.rpc('merged_show', { p_show: id });
  return error || typeof data !== 'string' ? null : data;
}
