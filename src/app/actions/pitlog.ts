'use server';
import { requireUser } from '@/lib/supabase/server';
import { admin, isSuspended } from '@/lib/supabase/admin';
import { backfill, callPitlog, pitlogReady, syncMessage } from '@/lib/pitlog';
import { back } from './util';

const PATH = '/me/settings#pitlog';

export async function connectPitlog() {
  const user = await requireUser(PATH);
  if (!pitlogReady()) back(PATH, 'The Pit Log link isn’t switched on yet.');
  if (await isSuspended(user.id)) back(PATH, 'Your account is suspended, so you can’t link Pit Log.');
  if (!user.email || !user.email_confirmed_at) back(PATH, 'Confirm your email first, then try again.');
  const r = await callPitlog<{ pitlog_uid?: string; handle?: string; __error?: unknown }>({ op: 'link', email: user.email, mb_user: user.id });
  if (!r?.pitlog_uid) back(PATH, r ? `No Pit Log account uses ${user.email}. Sign in to both sites with the same email to link them.` : 'Pit Log didn’t answer. Try again in a minute.');
  const { error } = await admin().from('pitlog_links').upsert({ user_id: user.id, pitlog_uid: r.pitlog_uid, pitlog_handle: (r.handle ?? '').slice(0, 40) });
  if (error) back(PATH, error.code === '23505' ? 'That Pit Log account is already linked to another MerchBabes account.' : 'That didn’t save. Try again.');
  const res = await backfill(user.id, r.pitlog_uid);
  back(PATH, syncMessage(res, true), res.ok ? 'm' : 'e');
}

/** Already linked: pull everything again (e.g. to bring in past shows). */
export async function resyncPitlog() {
  const user = await requireUser(PATH);
  const { data: link } = await admin().from('pitlog_links').select('pitlog_uid').eq('user_id', user.id).maybeSingle();
  if (!link) back(PATH, 'Link Pit Log first.');
  if (await isSuspended(user.id)) back(PATH, 'Your account is suspended, so shows can’t sync.');
  const res = await backfill(user.id, link.pitlog_uid);
  back(PATH, syncMessage(res), res.ok ? 'm' : 'e');
}

export async function disconnectPitlog() {
  const user = await requireUser(PATH);
  const svc = admin();
  const { data: link } = await svc.from('pitlog_links').select('pitlog_uid').eq('user_id', user.id).maybeSingle();
  if (link) await callPitlog({ op: 'unlink', pitlog_uid: link.pitlog_uid });
  await svc.from('pitlog_shows').delete().eq('user_id', user.id);
  await svc.from('attended').delete().eq('user_id', user.id);
  await svc.from('pitlog_links').delete().eq('user_id', user.id);
  back(PATH, 'Unlinked. Your past-show history from Pit Log was removed here; upcoming shows stay where they are.', 'm');
}
