'use server';
import { requireUser } from '@/lib/supabase/server';
import { db } from '@/lib/supabase/server';
import { admin, isAdmin } from '@/lib/supabase/admin';
import { text } from '@/lib/format';
import { back, friendly, overLimit } from './util';

export async function reportTarget(kind: 'want' | 'drop' | 'user' | 'show', id: string, returnTo: string, form: FormData) {
  await requireUser(returnTo);
  const reason = text(form.get('reason'), 600);
  if (reason.length < 10) back(returnTo, 'Tell the admin what’s wrong, in a sentence or two.');
  const s = await db();
  const { data: me } = await s.auth.getUser();
  if (me.user && await overLimit(s, 'reports', 'reporter_id', me.user.id, 10)) back(returnTo, 'You’ve sent a lot of reports in the last hour. The admin will get to them.');
  const { error } = await s.from('reports').insert({ target_kind: kind, target_id: id, reason });
  if (error) back(returnTo, error.code === '23505' ? 'You already reported this. The admin will review it.' : friendly(error));
  back(returnTo, 'Reported. The board admin will review it.', 'm');
}

/** Admin: take a listing down, suspend its owner, or dismiss the report. */
export async function resolveReport(reportId: string, action: 'remove' | 'ban' | 'dismiss') {
  const user = await requireUser('/admin');
  if (!(await isAdmin(user.id))) back('/', 'Admins only.');
  const svc = admin();
  const { data: r } = await svc.from('reports').select('*').eq('id', reportId).maybeSingle();
  if (!r) back('/admin', 'Report not found.');

  let owner: string | null = r.target_kind === 'user' ? r.target_id : null;
  if (r.target_kind === 'want') owner = (await svc.from('wants').select('owner_id').eq('id', r.target_id).maybeSingle()).data?.owner_id ?? null;
  if (r.target_kind === 'drop') owner = (await svc.from('drops').select('hero_id').eq('id', r.target_id).maybeSingle()).data?.hero_id ?? null;
  if (r.target_kind === 'show') owner = (await svc.from('shows').select('created_by').eq('id', r.target_id).maybeSingle()).data?.created_by ?? null;

  if (action === 'remove' && r.target_kind !== 'user') {
    await svc.from(r.target_kind === 'want' ? 'wants' : r.target_kind === 'show' ? 'shows' : 'drops').update({ status: 'removed' }).eq('id', r.target_id);
  }
  if (action === 'ban') {
    if (!owner) back('/admin', 'Couldn’t find who posted this.');
    if (owner === user.id) back('/admin', 'You can’t suspend your own account.');
    const { error } = await svc.rpc('ban_user', { p_user: owner });
    if (error) back('/admin', 'The suspension didn’t save. Try again.');
  }
  // Close every open report about the same target.
  await svc.from('reports').update({ status: action === 'dismiss' ? 'dismissed' : 'actioned', resolved_at: new Date().toISOString() })
    .eq('target_kind', r.target_kind).eq('target_id', r.target_id).eq('status', 'open');
  back('/admin', action === 'ban' ? 'Account suspended and its live listings taken down. Check its open orders below.' : action === 'remove' ? 'Listing removed.' : 'Report dismissed.', 'm');
}

async function requireAdmin() {
  const user = await requireUser('/admin');
  if (!(await isAdmin(user.id))) back('/', 'Admins only.');
  return user;
}

/** Admin: suspend or unsuspend an account. Suspending also takes its live listings down. */
export async function setSuspended(userId: string, suspend: boolean, returnTo: string) {
  const me = await requireAdmin();
  if (userId === me.id) back(returnTo, 'You can’t suspend your own account.');
  const svc = admin();
  const { data: target } = await svc.from('profiles').select('is_admin').eq('id', userId).maybeSingle();
  if (!target) back(returnTo, 'User not found.');
  if (target.is_admin) back(returnTo, 'Admins can’t be suspended here.');
  const { error } = suspend ? await svc.rpc('ban_user', { p_user: userId }) : await svc.from('profiles').update({ banned: false }).eq('id', userId);
  if (error) back(returnTo, 'That didn’t save. Try again.');
  back(returnTo, suspend ? 'Suspended. Their live listings were taken down.' : 'Unsuspended. Their old listings stay down; they can post new ones.', 'm');
}

/** Admin: take a listing down or put it back. */
export async function setListingRemoved(kind: 'want' | 'drop' | 'show', id: string, remove: boolean, returnTo: string) {
  await requireAdmin();
  const svc = admin();
  const table = kind === 'want' ? 'wants' : kind === 'show' ? 'shows' : 'drops';
  const { data: cur } = await svc.from(table).select('status').eq('id', id).maybeSingle();
  if (!cur) back(returnTo, 'Listing not found.');
  if (!remove && cur.status !== 'removed') back(returnTo, 'That listing isn’t removed.');
  const status = remove ? 'removed' : kind === 'want' ? 'open' : kind === 'show' ? 'listed' : 'available';
  const { error } = await svc.from(table).update({ status }).eq('id', id);
  if (error) back(returnTo, 'That didn’t save. Try again.');
  back(returnTo, remove ? 'Listing removed.' : 'Listing restored.', 'm');
}
