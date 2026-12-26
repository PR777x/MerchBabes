'use server';
import { redirect } from 'next/navigation';
import { safePath } from '@/lib/path';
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
  const to = safePath(next);
  if (form.get('adult') !== 'on') back(`/welcome?adult=1&next=${encodeURIComponent(to)}`, 'Tick the box to confirm you’re 18 or older.');
  await (await db()).rpc('confirm_adult', {});
  redirect(to);
}

type Svc = ReturnType<typeof admin>;
const fileOf = (url: string | null | undefined) => (url ?? '').split('?')[0].split('/').pop() ?? '';

/** File names of this person's photos that show in someone else's deal: photo checks, and the listing the deal came from. */
async function dealPhotos(svc: Svc, userId: string): Promise<Set<string> | null> {
  const { data: orders, error } = await svc.from('orders').select('id,want_id,drop_id').or(`buyer_id.eq.${userId},seller_id.eq.${userId}`).limit(1000);
  if (error) return null;
  const ids = (k: 'id' | 'want_id' | 'drop_id') => ((orders ?? []) as Record<string, string | null>[]).map((o) => o[k]).filter((x): x is string => !!x);
  const [checks, wants, drops] = await Promise.all([
    svc.from('photo_checks').select('photo_url').eq('author_id', userId).limit(1000),
    svc.from('wants').select('photo_url').eq('owner_id', userId).in('id', ids('want_id')).limit(1000),
    svc.from('drops').select('photo_urls').eq('hero_id', userId).in('id', ids('drop_id')).limit(1000),
  ]);
  if (checks.error || wants.error || drops.error) return null; // not sure what to keep, so the caller keeps everything
  return new Set([...(checks.data ?? []).map((c) => fileOf(c.photo_url)), ...(wants.data ?? []).map((w) => fileOf(w.photo_url)), ...(drops.data ?? []).flatMap((d) => ((d.photo_urls as string[] | null) ?? []).map(fileOf))]);
}

/** Empties the person's own folder of the "photos" bucket, minus `keep`. Best effort: never blocks the deletion. */
async function removeAllPhotos(svc: Svc, userId: string, keep: Set<string> | null = new Set()) {
  if (!keep) return;
  try {
    const names: string[] = [];
    for (let offset = 0; offset < 20000; offset += 1000) {
      const { data } = await svc.storage.from('photos').list(userId, { limit: 1000, offset });
      names.push(...(data ?? []).map((f: { name: string }) => f.name));
      if ((data?.length ?? 0) < 1000) break;
    }
    const gone = names.filter((n) => !keep.has(n)).map((n) => `${userId}/${n}`);
    for (let i = 0; i < gone.length; i += 500) await svc.storage.from('photos').remove(gone.slice(i, i + 500));
  } catch { /* best effort */ }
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
    await removeAllPhotos(svc, user.id);
    const { error } = await svc.auth.admin.deleteUser(user.id);
    if (error) back('/me/settings#delete', 'That didn’t work. Try again, or email us and we’ll do it for you.');
  } else {
    const { data: look } = await svc.from('profiles').select('banner_url').eq('id', user.id).maybeSingle();
    const { error } = await svc.rpc('scrub_account', { p_user: user.id });
    if (notYet(error)) back('/me/settings#delete', `${LATER} Until then, email us and we’ll delete it for you.`);
    if (error) back('/me/settings#delete', friendly(error));
    // Every upload goes, except pictures that are part of the other person's record of a deal.
    await removeAllPhotos(svc, user.id, await dealPhotos(svc, user.id));
    await removeOwnPhoto(svc, user.id, p!.avatar_url);
    await removeOwnPhoto(svc, user.id, (look as { banner_url?: string | null } | null)?.banner_url ?? null);
    // Soft delete: the sign-in can't be used again and its email is cleared, but the row stays for the deal records.
    await svc.auth.admin.deleteUser(user.id, true);
  }
  await s.auth.signOut().catch(() => undefined);
  redirect(`/?m=${encodeURIComponent('Your account is deleted. Thanks for being part of MerchBabes.')}`);
}
