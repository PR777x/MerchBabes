import 'server-only';
import type { db } from '@/lib/supabase/server';
import { isDefaultHandle } from '@/lib/format';

/** Where someone goes right after signing in: the welcome step if they haven't picked a handle yet, else where they were headed. */
export async function landingPath(s: Awaited<ReturnType<typeof db>>, next: string) {
  const { data: { user } } = await s.auth.getUser();
  const { data: p } = user ? await s.from('profiles').select('handle').eq('id', user.id).maybeSingle() : { data: null };
  return p && isDefaultHandle(p.handle) ? `/welcome?next=${encodeURIComponent(next)}` : next;
}
