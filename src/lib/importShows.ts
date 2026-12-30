import 'server-only';
import { admin } from '@/lib/supabase/admin';
import { publicDb } from '@/lib/supabase/public';
import { duplicateGroups, type ImportEvent, type KnownShow, type Listed } from '@/lib/sameShow';
import { todayISO } from '@/lib/shows';

const COLS = 'id,external_id,source,status,name,lineup,starts_on,doors,venue,address,city,ticket_url,going_count,created_at';
type Row = { id: string; external_id: string | null; source: string; status: string; name: string; lineup: string[] | null; starts_on: string; doors: string; venue: string; address: string; city: string; ticket_url: string | null; going_count: number; created_at: string };
const night = (r: Row) => ({ name: r.name, lineup: r.lineup ?? [], date: r.starts_on, time: r.doors, venue: r.venue, city: r.city, address: r.address });

/** Every row of a query. The database hands back 1,000 at most per request, whatever limit is asked for. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function everyRow<T>(query: () => any, page = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 50000; from += page) {
    const { data, error } = await query().order('id').range(from, from + page - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if ((data ?? []).length < page) break;
  }
  return out;
}

/** Shows already saved on this batch's dates, plus the ones these events belong to (a show can change date). */
export async function knownShows(events: ImportEvent[]): Promise<KnownShow[]> {
  const svc = admin();
  const dates = [...new Set(events.map((e) => e.date).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))];
  const ids = [...new Set(events.map((e) => e.id))];
  const rows = new Map<string, Row>();
  const add = (list: Row[]) => { for (const r of list) rows.set(r.id, r); };
  for (let i = 0; i < dates.length; i += 60) add(await everyRow<Row>(() => svc.from('shows').select(COLS).in('starts_on', dates.slice(i, i + 60))));
  for (let i = 0; i < ids.length; i += 100) add(await everyRow<Row>(() => svc.from('shows').select(COLS).in('external_id', ids.slice(i, i + 100))));
  return [...rows.values()].map((r) => ({ ...night(r), external_id: r.external_id, status: r.status, url: r.ticket_url }));
}

/** Upcoming shows that have more than one page. Reads only what any visitor can see, and changes nothing. */
export async function listDuplicates() {
  const s = publicDb(), t = todayISO();
  const [shows, wants, drops] = await Promise.all([
    everyRow<Row>(() => s.from('shows').select(COLS).gte('starts_on', t)),
    everyRow<{ show_id: string }>(() => s.from('wants').select('id,show_id').not('show_id', 'is', null)),
    everyRow<{ show_id: string }>(() => s.from('drops').select('id,show_id').not('show_id', 'is', null)),
  ]);
  const tally = (l: { show_id: string }[]) => l.reduce((m, r) => m.set(r.show_id, (m.get(r.show_id) ?? 0) + 1), new Map<string, number>());
  const w = tally(wants), d = tally(drops);
  const rows: Listed[] = shows.map((r) => ({ ...night(r), id: r.id, source: r.source, status: r.status, external_id: r.external_id, url: r.ticket_url, created_at: r.created_at, activity: (w.get(r.id) ?? 0) + (d.get(r.id) ?? 0) + r.going_count }));
  const by = new Map(shows.map((r) => [r.id, r]));
  const groups = duplicateGroups(rows).map((g) => g.map((r) => ({
    id: r.id, name: r.name, date: r.date, time: r.time, venue: r.venue, city: r.city, listed_by: r.source === 'user' ? 'fan' : 'import',
    wants: w.get(r.id) ?? 0, drops: d.get(r.id) ?? 0, going: by.get(r.id)?.going_count ?? 0, url: r.url ?? null })));
  return { checked: shows.length, groups, rows };
}
