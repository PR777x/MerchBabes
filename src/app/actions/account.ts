'use server';
import { redirect } from 'next/navigation';
import { db, requireUser } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { removeOwnPhoto } from '@/lib/photos';
import { back, friendly } from './util';

const notYet = (e: { code?: string; message?: string } | null) => !!e && (e.code === 'PGRST204' || e.code === 'PGRST202' || e.code === '42703' || e.code === '42883' || /column|function/i.test(e.message ?? ''));
const LATER = 'This turns on after the latest database update.';

/** "Show my past shows" and "Hide my profile" (SQL 0018). */
export async function savePrivacy(form: FormData) {
  const user = await requireUser('/me/settings#privacy');
  const { error } = await (await db()).from('profiles')
    .update({ history_public: form.get('history_public') === 'on', hidden: form.get('hidden') === 'on' }).eq('id', user.id);
  if (notYet(error)) back('/me/settings#privacy', LATER);
  back('/me/settings#privacy', error ? friendly(error) : 'Privacy settings saved.', error ? 'e' : 'm');
}

/** The "I'm 18 or older" box, for people who joined before it was on the welcome page. */
export async function confirmAdult(next: string, form: FormData) {
  await requireUser('/welcome');
  const to = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  if (form.get('adult') !== 'on') back(`/welcome?adult=1&next=${encodeURIComponent(to)}`, 'Tick the box to confirm you’re 18 or older.');
  await (await db()).rpc('confirm_adult', {});
  redirect(to);
}

/**
 * Delete my account. Nobody with an open deal can leave mid-deal.
 * No deal history: the sign-in is deleted and everything with it.
 * Deal history: the other person keeps their record of the deal, so the profile is scrubbed to "Deleted account",
 * everything personal is removed, and the sign-in is closed for good.
 */
export async function deleteAccount(form: FormData) {
  const user = await requireUser('/me/settings#delete');
  const s = await db(), svc = admin();
  const { data: p } = await s.from('profiles').select('handle,avatar_url').eq('id', user.id).single();
  const typed = String(form.get('confirm') ?? '').trim().toLowerCase().replace(/^@/, '');
  if (!p || typed !== p.handle) back('/me/settings#delete', 'Type your handle exactly as shown to confirm.');

  const mineOr = `buyer_id.eq.${user.id},seller_id.eq.${user.id}`;
  const [{ data: open }, { count: deals }] = await Promise.all([
    svc.from('orders').select('id').or(mineOr).not('status', 'in', '(released,refunded,cancelled)').limit(1),
    svc.from('orders').select('id', { count: 'exact', head: true }).or(mineOr),
  ]);
  if (open?.length) back('/me/settings#delete', 'Finish or cancel your open deals first, then you can delete your account.');

  if (!deals) {
    // Photos live in the person's own folder of the "photos" bucket.
    try {
      const { data: files } = await svc.storage.from('photos').list(user.id, { limit: 1000 });
      if (files?.length) await svc.storage.from('photos').remove(files.map((f: { name: string }) => `${user.id}/${f.name}`));
    } catch { /* best effort */ }
    const { error } = await svc.auth.admin.deleteUser(user.id);
    if (error) back('/me/settings#delete', 'That didn’t work. Try again, or email us and we’ll do it for you.');
  } else {
    const { data: look } = await svc.from('profiles').select('banner_url').eq('id', user.id).maybeSingle();
    const { error } = await svc.rpc('scrub_account', { p_user: user.id });
    if (notYet(error)) back('/me/settings#delete', `${LATER} Until then, email us and we’ll delete it for you.`);
    if (error) back('/me/settings#delete', friendly(error));
    await removeOwnPhoto(svc, user.id, p!.avatar_url);
    await removeOwnPhoto(svc, user.id, (look as { banner_url?: string | null } | null)?.banner_url ?? null);
    // Soft delete: the sign-in can't be used again and its email is cleared, but the row stays for the deal records.
    await svc.auth.admin.deleteUser(user.id, true);
  }
  await s.auth.signOut().catch(() => undefined);
  redirect(`/?m=${encodeURIComponent('Your account is deleted. Thanks for being part of MerchBabes.')}`);
}
