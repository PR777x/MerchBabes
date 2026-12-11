import { admin } from '@/lib/supabase/admin';
import { importToken, json } from '@/lib/importAuth';
import { runDigest } from '@/lib/digest';
import { clearStockImages } from '@/lib/stockImages';

export const dynamic = 'force-dynamic';

/** Daily upkeep after the import: band counts, show-tomorrow reminders, "show's over" nudges. */
export async function POST(req: Request) {
  const token = importToken(req);
  if (!token) return json({ error: 'Missing import code' }, 401);
  const { data, error } = await admin().rpc('daily_jobs', { p_token: token });
  if (error) return json({ error: error.message }, error.code === '42501' ? 403 : 500);
  const [digest, images] = await Promise.all([
    runDigest().catch((e) => ({ sent: 0, skipped: String(e) })),
    clearStockImages().catch((e) => ({ error: String(e) })),
  ]);
  // Keep per-account page counts 90 days and browser errors 30 days.
  try {
    const svc = (await import('@/lib/supabase/admin')).admin();
    await svc.from('user_screens').delete().lt('day', new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10));
    await svc.from('app_errors').delete().lt('at', new Date(Date.now() - 30 * 864e5).toISOString());
  } catch { /* before SQL 0015 */ }
  return json({ ...(data as object), digest, stock_images_cleared: images });
}
