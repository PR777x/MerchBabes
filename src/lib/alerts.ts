import 'server-only';
import { admin } from '@/lib/supabase/admin';
import { pushTo } from '@/lib/push';

type Note = { title: string; body: string; link: string };
const likeExact = (s: string) => s.trim().replace(/[\\%_]/g, (c) => `\\${c}`);

/** One bell notification per person, most specific reason wins (later sets override earlier). Never emails. */
async function send(to: Map<string, Note>, actorId: string) {
  to.delete(actorId);
  const rows = Array.from(to.entries()).slice(0, 2000).map(([user_id, n]) => ({ user_id, title: n.title.slice(0, 160), body: n.body.slice(0, 400), link: n.link }));
  const svc = admin();
  for (let i = 0; i < rows.length; i += 500) await svc.from('notifications').insert(rows.slice(i, i + 500));
  // Phone alerts: one per person, grouped by message so each send carries the right text.
  const byText = new Map<string, { n: Note; ids: string[] }>();
  for (const [id, n] of to) { const k = n.title + n.link; byText.set(k, { n, ids: [...(byText.get(k)?.ids ?? []), id] }); }
  for (const { n, ids } of byText.values()) await pushTo(ids, { title: n.title, body: n.body, link: n.link });
}

async function followersOf(artists: string[]) {
  const out = new Set<string>(), svc = admin();
  for (const a of artists.slice(0, 20)) {
    const { data, error } = await svc.from('follows').select('user_id').ilike('artist', likeExact(a)).limit(1000);
    if (error) break;
    for (const r of data ?? []) out.add(r.user_id);
  }
  return out;
}

/** New show: everyone following someone on the lineup. */
export async function alertFollowers(artists: string[], actorId: string, n: Note) {
  try {
    const to = new Map<string, Note>();
    for (const u of await followersOf(artists)) to.set(u, n);
    await send(to, actorId);
  } catch (e) { console.error('alertFollowers failed', e); }
}

/** New want: followers of the band, heroes holding drops for the band, and heroes going to its show. */
export async function alertNewWant(w: { id: string; artist: string; item: string; show_id?: string | null; show_name: string; city: string }, actorId: string) {
  try {
    const svc = admin(), link = `/wants/${w.id}`, to = new Map<string, Note>();
    const where = `${w.show_name ? ` from ${w.show_name}` : ''}${w.city ? ` in ${w.city}` : ''}`;
    for (const u of await followersOf([w.artist])) to.set(u, { title: `New want: ${w.artist} — ${w.item}`, body: `A fan wants it${where}. Heading there? Offer to grab it.`, link });
    const { data: holders } = await svc.from('drops').select('hero_id').eq('status', 'available').ilike('artist', likeExact(w.artist)).limit(200);
    for (const d of holders ?? []) to.set(d.hero_id, { title: `A fan wants ${w.artist} merch`, body: `Someone posted a want for ${w.item}${where}. You have a ${w.artist} drop up, so you might have it.`, link });
    if (w.show_id) {
      const { data: goers } = await svc.from('show_going').select('user_id').eq('show_id', w.show_id).eq('can_grab', true).limit(500);
      for (const g of goers ?? []) to.set(g.user_id, { title: `Wanted at ${w.show_name || 'your show'}: ${w.artist} — ${w.item}`, body: 'You said you can grab merch at this show. Offer to grab it before doors.', link });
    }
    await send(to, actorId);
  } catch (e) { console.error('alertNewWant failed', e); }
}

/** New drop: followers of the band, and fans with an open want for the band. */
export async function alertNewDrop(d: { id: string; artist: string; item: string; price: string; show_name: string; city: string }, actorId: string) {
  try {
    const svc = admin(), link = `/drops/${d.id}`, to = new Map<string, Note>();
    const where = `${d.show_name ? ` · ${d.show_name}` : ''}${d.city ? ` · ${d.city}` : ''}`;
    for (const u of await followersOf([d.artist])) to.set(u, { title: `New drop: ${d.artist} — ${d.item}`, body: `${d.price}${where}. Claim it before it’s gone.`, link });
    const { data: wanters } = await svc.from('wants').select('owner_id,item').eq('status', 'open').ilike('artist', likeExact(d.artist)).limit(300);
    for (const w of wanters ?? []) to.set(w.owner_id, { title: `A ${d.artist} drop just went up`, body: `${d.item} at ${d.price}${where}. You’re looking for ${w.item}; check if it matches.`, link });
    await send(to, actorId);
  } catch (e) { console.error('alertNewDrop failed', e); }
}
