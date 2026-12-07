import { publicDb } from '@/lib/supabase/public';
import { importToken, json } from '@/lib/importAuth';

export const dynamic = 'force-dynamic';

/** Daily upkeep after the import: band counts, show-tomorrow reminders, "show's over" nudges. */
export async function POST(req: Request) {
  const token = importToken(req);
  if (!token) return json({ error: 'Missing import code' }, 401);
  const { data, error } = await publicDb().rpc('daily_jobs', { p_token: token });
  if (error) return json({ error: error.message }, error.code === '42501' ? 403 : 500);
  return json(data);
}
