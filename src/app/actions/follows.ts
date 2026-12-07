'use server';
import { db, requireUser } from '@/lib/supabase/server';
import { back } from './util';

const MAX_FOLLOWS = 100;
const clean = (a: string) => a.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);

export async function follow(artist: string, returnTo: string) {
  const user = await requireUser(returnTo);
  const a = clean(artist);
  if (!a) back(returnTo, 'Add an artist name.');
  const s = await db();
  const { count } = await s.from('follows').select('artist', { count: 'exact', head: true }).eq('user_id', user.id);
  if ((count ?? 0) >= MAX_FOLLOWS) back(returnTo, `You can follow up to ${MAX_FOLLOWS} artists. Unfollow a few first.`);
  const { error } = await s.from('follows').insert({ user_id: user.id, artist: a });
  if (error && error.code !== '23505') back(returnTo, 'That didn’t save. Try again.');
  back(returnTo, `Following ${a}. New wants, drops and shows for them land in your bell.`, 'm');
}

export async function unfollow(artist: string, returnTo: string) {
  const user = await requireUser(returnTo);
  const s = await db();
  const { error } = await s.from('follows').delete().eq('user_id', user.id).ilike('artist', artist.replace(/[\\%_]/g, (c) => `\\${c}`));
  back(returnTo, error ? 'That didn’t save. Try again.' : `Unfollowed ${artist}.`, error ? 'e' : 'm');
}

export async function followFromForm(returnTo: string, form: FormData) {
  return follow(String(form.get('artist') ?? ''), returnTo);
}
