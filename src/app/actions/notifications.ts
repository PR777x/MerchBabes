'use server';
import { db, requireUser } from '@/lib/supabase/server';
import { back } from './util';

export async function markAllRead() {
  const user = await requireUser('/notifications');
  const { error } = await (await db()).from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', user.id).is('read_at', null);
  back('/notifications', error ? 'That didn’t work. Try again.' : 'All caught up.', error ? 'e' : 'm');
}
