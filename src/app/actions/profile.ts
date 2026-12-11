'use server';
import { db, requireUser } from '@/lib/supabase/server';
import { removeOwnPhoto, uploadPhoto } from '@/lib/photos';
import { ACCENTS, BANNERS } from '@/lib/profile';
import { text } from '@/lib/format';
import { back, friendly } from './util';

const missingColumn = (e: { code?: string; message?: string } | null) => !!e && (e.code === 'PGRST204' || e.code === '42703' || /column/i.test(e.message ?? ''));

export async function updateProfile(form: FormData) {
  const user = await requireUser('/me/edit');
  const handle = String(form.get('handle') ?? '').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,24}$/.test(handle)) back('/me/edit#about', 'Handles are 3–24 characters: letters, numbers and underscores.');
  const ig = String(form.get('instagram') ?? '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '');
  if (ig && !/^[A-Za-z0-9._]{1,30}$/.test(ig)) back('/me/edit#about', 'That doesn’t look like an Instagram handle.');
  const base = { handle, display_name: text(form.get('display_name'), 60), bio: text(form.get('bio'), 200), home_metro: text(form.get('home_metro'), 60) };
  const about = String(form.get('about') ?? '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 800);
  const s = await db();
  let { error } = await s.from('profiles').update({ ...base, about, instagram: ig }).eq('id', user.id);
  if (missingColumn(error)) ({ error } = await s.from('profiles').update(base).eq('id', user.id));
  if (error) back('/me/edit#about', error.code === '23505' ? 'That handle is taken.' : friendly(error));
  back('/me/edit#about', 'Profile saved.', 'm');
}

/** Avatar, banner photo or preset, and accent color. Images arrive already cropped and resized in the browser. */
export async function saveLook(form: FormData) {
  const user = await requireUser('/me/edit');
  const s = await db();
  const { data: cur } = await s.from('profiles').select('avatar_url').eq('id', user.id).single();
  const { data: curBanner } = await s.from('profiles').select('banner_url').eq('id', user.id).maybeSingle();
  const patch: Record<string, string | null> = {};
  try {
    const a = await uploadPhoto(s, user.id, form.get('avatar'));
    if (a) { patch.avatar_url = a; await removeOwnPhoto(s, user.id, cur?.avatar_url); }
    else if (form.get('avatar_remove') === 'on') { patch.avatar_url = null; await removeOwnPhoto(s, user.id, cur?.avatar_url); }
    const b = await uploadPhoto(s, user.id, form.get('banner'));
    if (b) { patch.banner_url = b; await removeOwnPhoto(s, user.id, curBanner?.banner_url); }
    else if (form.get('banner_remove') === 'on') { patch.banner_url = null; await removeOwnPhoto(s, user.id, curBanner?.banner_url); }
  } catch (e) { back('/me/edit#look', (e as Error).message); }
  const style = String(form.get('banner_style') ?? ''), accent = String(form.get('accent') ?? '');
  if (style in BANNERS) patch.banner_style = style;
  if (accent in ACCENTS) patch.accent = accent;
  let { error } = await s.from('profiles').update(patch).eq('id', user.id);
  if (missingColumn(error) && 'avatar_url' in patch) {
    ({ error } = await s.from('profiles').update({ avatar_url: patch.avatar_url }).eq('id', user.id));
    if (!error) back('/me/edit#look', 'Avatar saved. Banners and colors start working after the latest database update.', 'm');
  }
  if (error) back('/me/edit#look', friendly(error));
  back('/me/edit#look', 'Saved. Tap Profile to see how it looks.', 'm');
}

export async function setDigest(on: boolean) {
  const user = await requireUser('/me/settings');
  const { error } = await (await db()).from('profiles').update({ email_digest: on }).eq('id', user.id);
  back('/me/settings#email', error ? 'That didn’t save. Try again.' : on ? 'Morning email is on.' : 'Morning email is off.', error ? 'e' : 'm');
}

export async function resetCalendar() {
  const user = await requireUser('/me/settings#calendar');
  const { calToken } = await import('@/lib/cal');
  const t = await calToken(user.id, true);
  back('/me/settings#calendar', t ? 'New calendar link made. The old one stops working; re-add the new one in your calendar app.' : 'Calendar links turn on after the latest database update.', t ? 'm' : 'e');
}

/** Settings → Notifications: phone / email / off for each category. */
export async function saveNotifyPrefs(form: FormData) {
  const path = '/me/settings#notifications';
  const user = await requireUser(path);
  const { CATS, DIGEST_CATS } = await import('@/lib/prefs');
  const prefs: Record<string, { p: boolean; e: boolean; off: boolean }> = {};
  for (const c of CATS) {
    const off = !c.locked && form.get(`${c.key}:off`) === 'on';
    const p = !off && form.get(`${c.key}:p`) === 'on', e = !off && form.get(`${c.key}:e`) === 'on';
    prefs[c.key] = { p, e, off: off || (!c.locked && !p && !e) };
  }
  const s = await db();
  const { error } = await s.from('notify_prefs').upsert({ user_id: user.id, prefs, updated_at: new Date().toISOString() });
  if (error) back(path, /notify_prefs/.test(error.message) ? 'Notification choices turn on after the latest database update.' : 'That didn’t save. Try again.', 'e');
  // Keep the older single switch in step: on if any morning-email category is on.
  await s.from('profiles').update({ email_digest: DIGEST_CATS.some((k) => prefs[k].e) }).eq('id', user.id);
  back(path, 'Saved. You’ll get each kind of notice the way you picked.', 'm');
}
