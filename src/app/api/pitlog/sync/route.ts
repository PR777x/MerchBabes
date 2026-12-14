import { admin, isSuspended } from '@/lib/supabase/admin';
import { applyPitlogRemove, applyPitlogUpsert, authorizedPitlog } from '@/lib/pitlog';

export const dynamic = 'force-dynamic';
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/** Pit Log's server tells us a linked person's upcoming show changed. */
export async function POST(req: Request) {
  if (!authorizedPitlog(req)) return json({ error: 'not allowed' }, 401);
  const b = await req.json().catch(() => null);
  const uid = String(b?.pitlog_uid ?? '').slice(0, 128), showId = String(b?.pitlog_show_id ?? '').slice(0, 128);
  if (!uid) return json({ error: 'bad request' }, 400);
  const svc = admin();
  const { data: link } = await svc.from('pitlog_links').select('user_id').eq('pitlog_uid', uid).maybeSingle();
  if (!link) return json({ ok: true, linked: false }); // unlinked on this side; nothing to do
  if (b.op === 'unlink') { // unlinked from Pit Log's Settings → Linked sites
    await svc.from('pitlog_shows').delete().eq('user_id', link.user_id);
    await svc.from('attended').delete().eq('user_id', link.user_id);
    await svc.from('pitlog_links').delete().eq('user_id', link.user_id);
    return json({ ok: true });
  }
  if (!showId) return json({ error: 'bad request' }, 400);
  // Suspended accounts are read-only: Pit Log changes aren't applied (Pit Log itself is unaffected).
  if (await isSuspended(link.user_id)) return json({ ok: true, skipped: 'suspended' });
  if (b.op === 'remove') { await applyPitlogRemove(link.user_id, showId); return json({ ok: true }); }
  if (b.op === 'upsert' && b.show) return json({ ok: true, show_id: await applyPitlogUpsert(link.user_id, showId, b.show) });
  return json({ error: 'unknown op' }, 400);
}
