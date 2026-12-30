import { admin } from '@/lib/supabase/admin';
import { importToken, json } from '@/lib/importAuth';
import { planImport, type ImportEvent } from '@/lib/sameShow';
import { knownShows } from '@/lib/importShows';

export const dynamic = 'force-dynamic';

// Runs as the server (no 3-second anonymous query limit); the database still checks the import code.
/** Saves a batch of tour dates and band details from the daily import. The database verifies the code. */
export async function POST(req: Request) {
  const token = importToken(req);
  if (!token) return json({ error: 'Missing import code' }, 401);
  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.events) || !Array.isArray(body.artists)) return json({ error: 'Bad body' }, 400);
  let events = body.events.slice(0, 500), joined = 0;
  // Nothing below may write unless the code is right, and only the database can tell: an empty import checks it.
  const { error: denied } = await admin().rpc('import_catalog', { p_token: token, p_events: [], p_artists: [] });
  if (denied) return json({ error: denied.message }, denied.code === '42501' ? 403 : 500);
  if (events.length) {
    // One show, one page: a second listing of a show we have (usually a resale copy) is joined to it here.
    const rows = events.filter((e: unknown): e is ImportEvent => !!e && typeof (e as ImportEvent).id === 'string' && !!(e as ImportEvent).id && typeof (e as ImportEvent).date === 'string')
      .map((e: ImportEvent) => ({ ...e, name: String(e.name ?? ''), lineup: Array.isArray(e.lineup) ? e.lineup.map(String) : [], time: String(e.time ?? ''), venue: String(e.venue ?? ''), city: String(e.city ?? ''), address: String(e.address ?? '') }));
    let known;
    // Without the saved shows we can't tell a new show from a copy, so stop and let the job show the error.
    try { known = await knownShows(rows); } catch (e) { return json({ error: `Couldn’t read the saved shows: ${(e as Error).message}` }, 500); }
    const plan = planImport(rows, known);
    // Hand pages over to the better listing before saving, so the database finds them under the new id.
    for (const { from, to } of plan.relink) {
      const { error } = await admin().from('shows').update({ external_id: to }).eq('external_id', from).neq('status', 'removed');
      if (error) return json({ error: `Couldn’t hand a show’s page over: ${error.message}` }, 500);
    }
    events = plan.events; joined = plan.joined;
  }
  const { data, error } = await admin().rpc('import_catalog', { p_token: token, p_events: events, p_artists: body.artists.slice(0, 500) });
  if (error) return json({ error: error.message }, error.code === '42501' ? 403 : 500);
  return json({ ...(data as object), joined });
}
