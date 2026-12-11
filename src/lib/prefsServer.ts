import 'server-only';
import { admin } from '@/lib/supabase/admin';
import { prefFor, type Cat, type Prefs } from '@/lib/prefs';

/** Notification choices for a set of people (missing = defaults). */
export async function prefsOf(ids: string[]): Promise<Map<string, Prefs>> {
  const out = new Map<string, Prefs>();
  const uniq = [...new Set(ids)];
  for (let i = 0; i < uniq.length; i += 500) {
    const { data, error } = await admin().from('notify_prefs').select('user_id,prefs').in('user_id', uniq.slice(i, i + 500));
    if (error) return out; // before SQL 0016: everyone gets the defaults
    for (const r of (data ?? []) as { user_id: string; prefs: Prefs }[]) out.set(r.user_id, r.prefs);
  }
  return out;
}

/** The people in `ids` who want this category on their phone / by email. */
export async function wanting(ids: string[], cat: Cat, channel: 'p' | 'e') {
  const prefs = await prefsOf(ids);
  return ids.filter((id) => prefFor(prefs.get(id), cat)[channel]);
}

/** Inserts bell rows, dropping the category field if the database doesn't have it yet. */
export async function insertNotices(rows: Record<string, unknown>[]) {
  const svc = admin();
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    let { error } = await svc.from('notifications').insert(chunk);
    if (error && /category|emailed/.test(error.message)) ({ error } = await svc.from('notifications').insert(chunk.map(({ category: _c, emailed: _e, ...r }) => r)));
    if (error && !/notifications/.test(error.message)) console.error('notice insert failed', error.message);
  }
}
