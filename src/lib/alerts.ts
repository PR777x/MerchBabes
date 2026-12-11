import 'server-only';
import { admin } from '@/lib/supabase/admin';
import { pushTo } from '@/lib/push';
import { matches, type Listing, type Saved } from '@/lib/searches';
import { prefFor, type Cat } from '@/lib/prefs';
import { prefsOf, insertNotices } from '@/lib/prefsServer';

type Note = { title: string; body: string; link: string; cat?: Cat };
const likeExact = (s: string) => s.trim().replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * One bell notification per person, most specific reason wins (later sets override earlier).
 * Phone alerts go to people who want that category on their phone; email comes later in the morning email.
 */
async function send(to: Map<string, Note>, actorId: string) {
  to.delete(actorId);
  const entries = Array.from(to.entries()).slice(0, 2000);
  const prefs = await prefsOf(entries.map(([id]) => id));
  const live = entries.filter(([id, n]) => !prefFor(prefs.get(id), n.cat ?? 'bands').off);
  await insertNotices(live.map(([user_id, n]) => ({ user_id, title: n.title.slice(0, 160), body: n.body.slice(0, 400), link: n.link, category: n.cat ?? 'bands', emailed: false })));
  // Phone alerts: one per person, grouped by message so each send carries the right text.
  const byText = new Map<string, { n: Note; ids: string[] }>();
  for (const [id, n] of live) { if (!prefFor(prefs.get(id), n.cat ?? 'bands').p) continue; const k = n.title + n.link; byText.set(k, { n, ids: [...(byText.get(k)?.ids ?? []), id] }); }
  for (const { n, ids } of byText.values()) await pushTo(ids, { title: n.title, body: n.body, link: n.link });
}

/** Saved searches that match a new listing. Most specific reason, so it overrides follower notices. */
async function savedMatches(l: Listing, to: Map<string, Note>, link: string) {
  const { data, error } = await admin().from('saved_searches').select('id,user_id,artist,words,size,max_cents,kind').in('kind', [l.kind, 'both']).limit(5000);
  if (error) return; // before SQL 0013
  for (const sv of (data ?? []) as Saved[]) {
    if (!matches(sv, l)) continue;
    to.set(sv.user_id, { title: `Saved search match: ${l.artist} — ${l.item}`, cat: 'matches', body: l.kind === 'drops' ? `A hero just posted it${l.cents ? ` for $${(l.cents / 100).toFixed(2).replace(/\.00$/, '')}` : ''}${l.city ? ` · ${l.city}` : ''}. Claim it before it’s gone.` : `A fan wants it${l.show_name ? ` from ${l.show_name}` : ''}${l.city ? ` in ${l.city}` : ''}. Going? Offer to grab it.`, link });
  }
}

/** People who follow this person (heroes and fans they like dealing with). */
async function personFollowers(personId: string) {
  const { data, error } = await admin().from('user_follows').select('follower').eq('followee', personId).limit(2000);
  return error ? [] : (data ?? []).map((r: { follower: string }) => r.follower);
}

async function handleOf(id: string) {
  const { data } = await admin().from('profiles').select('handle').eq('id', id).maybeSingle();
  return (data?.handle as string | undefined) ?? 'someone';
}

/** Bell + phone alert for one person (never emails). */
export async function alertOne(userId: string, n: Note, actorId: string) {
  try { await send(new Map([[userId, n]]), actorId); } catch (e) { console.error('alertOne failed', e); }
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
    for (const u of await followersOf(artists)) to.set(u, { cat: 'bands', ...n });
    await send(to, actorId);
  } catch (e) { console.error('alertFollowers failed', e); }
}

/** New want: followers of the band, heroes holding drops for the band, and heroes going to its show. */
export async function alertNewWant(w: { id: string; artist: string; item: string; size?: string; max_cents?: number | null; show_id?: string | null; show_name: string; city: string }, actorId: string) {
  try {
    const svc = admin(), link = `/wants/${w.id}`, to = new Map<string, Note>();
    const where = `${w.show_name ? ` from ${w.show_name}` : ''}${w.city ? ` in ${w.city}` : ''}`;
    const fans = await personFollowers(actorId);
    if (fans.length) { const h = await handleOf(actorId); for (const u of fans) to.set(u, { cat: 'people', title: `@${h} wants ${w.artist} — ${w.item}`, body: `Someone you follow posted a want${where}. Heading there? Offer to grab it.`, link }); }
    for (const u of await followersOf([w.artist])) to.set(u, { cat: 'bands', title: `New want: ${w.artist} — ${w.item}`, body: `A fan wants it${where}. Heading there? Offer to grab it.`, link });
    const { data: holders } = await svc.from('drops').select('hero_id').eq('status', 'available').ilike('artist', likeExact(w.artist)).limit(200);
    for (const d of holders ?? []) to.set(d.hero_id, { cat: 'matches', title: `A fan wants ${w.artist} merch`, body: `Someone posted a want for ${w.item}${where}. You have a ${w.artist} drop up, so you might have it.`, link });
    if (w.show_id) {
      const { data: goers } = await svc.from('show_going').select('user_id').eq('show_id', w.show_id).eq('can_grab', true).limit(500);
      for (const g of goers ?? []) to.set(g.user_id, { cat: 'shows', title: `Wanted at ${w.show_name || 'your show'}: ${w.artist} — ${w.item}`, body: 'You said you can grab merch at this show. Offer to grab it before doors.', link });
    }
    await savedMatches({ kind: 'wants', artist: w.artist, item: w.item, show_name: w.show_name, city: w.city, sizes: w.size ? [w.size] : [], cents: w.max_cents ?? null }, to, link);
    await send(to, actorId);
  } catch (e) { console.error('alertNewWant failed', e); }
}

/** New drop: followers of the band, and fans with an open want for the band. */
export async function alertNewDrop(d: { id: string; artist: string; item: string; price: string; price_cents?: number; sizes?: string[]; show_name: string; city: string }, actorId: string) {
  try {
    const svc = admin(), link = `/drops/${d.id}`, to = new Map<string, Note>();
    const where = `${d.show_name ? ` · ${d.show_name}` : ''}${d.city ? ` · ${d.city}` : ''}`;
    const fans = await personFollowers(actorId);
    if (fans.length) { const h = await handleOf(actorId); for (const u of fans) to.set(u, { cat: 'people', title: `@${h} posted a drop: ${d.artist} — ${d.item}`, body: `${d.price}${where}. Someone you follow; claim it before it’s gone.`, link }); }
    for (const u of await followersOf([d.artist])) to.set(u, { cat: 'bands', title: `New drop: ${d.artist} — ${d.item}`, body: `${d.price}${where}. Claim it before it’s gone.`, link });
    const { data: wanters } = await svc.from('wants').select('owner_id,item').eq('status', 'open').ilike('artist', likeExact(d.artist)).limit(300);
    for (const w of wanters ?? []) to.set(w.owner_id, { cat: 'matches', title: `A ${d.artist} drop just went up`, body: `${d.item} at ${d.price}${where}. You’re looking for ${w.item}; check if it matches.`, link });
    await savedMatches({ kind: 'drops', artist: d.artist, item: d.item, show_name: d.show_name, city: d.city, sizes: d.sizes ?? [], cents: d.price_cents ?? null }, to, link);
    await send(to, actorId);
  } catch (e) { console.error('alertNewDrop failed', e); }
}
