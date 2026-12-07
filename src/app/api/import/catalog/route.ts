import { admin } from '@/lib/supabase/admin';
import { importToken, json } from '@/lib/importAuth';

export const dynamic = 'force-dynamic';

// Runs as the server (no 3-second anonymous query limit); the database still checks the import code.
/** Saves a batch of tour dates and band details from the daily import. The database verifies the code. */
export async function POST(req: Request) {
  const token = importToken(req);
  if (!token) return json({ error: 'Missing import code' }, 401);
  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.events) || !Array.isArray(body.artists)) return json({ error: 'Bad body' }, 400);
  const { data, error } = await admin().rpc('import_catalog', { p_token: token, p_events: body.events.slice(0, 500), p_artists: body.artists.slice(0, 500) });
  if (error) return json({ error: error.message }, error.code === '42501' ? 403 : 500);
  return json(data);
}
