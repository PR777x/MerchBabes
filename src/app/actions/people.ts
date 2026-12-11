'use server';
import { db, requireUser } from '@/lib/supabase/server';
import { alertOne } from '@/lib/alerts';
import { back, friendly } from './util';

const safe = (p: string, fallback: string) => (typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') ? p : fallback);

export async function followPerson(personId: string, returnTo: string) {
  const path = safe(returnTo, '/people');
  const user = await requireUser(path);
  if (personId === user.id) back(path, 'That’s you.');
  const s = await db();
  const { error } = await s.from('user_follows').insert({ follower: user.id, followee: personId });
  if (error && error.code !== '23505') back(path, /user_follows/.test(error.message) && !/row-level/.test(error.message) ? 'Following people turns on after the latest database update.' : /row-level/.test(error.message) ? 'You can’t follow this person.' : friendly(error));
  if (!error) {
    const { data: me } = await s.from('profiles').select('handle').eq('id', user.id).maybeSingle();
    const h = (me?.handle as string | undefined) ?? '';
    await alertOne(personId, { cat: 'people', title: `@${h} followed you`, body: 'They’ll hear about your new drops and wants. Follow back if you liked dealing with them.', link: `/u/${h}` }, user.id);
  }
  back(path, 'Following. You’ll get an alert when they post a drop or a want.', 'm');
}

export async function unfollowPerson(personId: string, returnTo: string) {
  const path = safe(returnTo, '/people');
  const user = await requireUser(path);
  await (await db()).from('user_follows').delete().eq('follower', user.id).eq('followee', personId);
  back(path, 'Unfollowed.', 'm');
}
