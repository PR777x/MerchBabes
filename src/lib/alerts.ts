import 'server-only';
import { admin } from '@/lib/supabase/admin';

const likeExact = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * In-app alerts for everyone following any of these artists (never the person who posted).
 * Bell only, no email, so following popular bands can't flood an inbox. Quietly does nothing before
 * the follows table exists.
 */
export async function alertFollowers(artists: string[], actorId: string, n: { title: string; body: string; link: string }) {
  try {
    const svc = admin();
    const users = new Set<string>();
    for (const a of artists.slice(0, 20)) {
      const { data, error } = await svc.from('follows').select('user_id').ilike('artist', likeExact(a.trim())).limit(1000);
      if (error) return;
      for (const r of data ?? []) users.add(r.user_id);
    }
    users.delete(actorId);
    const rows = Array.from(users).slice(0, 2000).map((user_id) => ({ user_id, title: n.title.slice(0, 160), body: n.body.slice(0, 400), link: n.link }));
    for (let i = 0; i < rows.length; i += 500) await svc.from('notifications').insert(rows.slice(i, i + 500));
  } catch (e) { console.error('alertFollowers failed', e); }
}
