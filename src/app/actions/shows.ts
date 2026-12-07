'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db, requireUser } from '@/lib/supabase/server';
import { uploadPhoto } from '@/lib/photos';
import { alertFollowers } from '@/lib/alerts';
import { pushGoingToPitlog, pushNotGoingToPitlog } from '@/lib/pitlog';
import { text } from '@/lib/format';
import { KINDS, parseLineup, dateRange, todayISO } from '@/lib/shows';
import { back, friendly, overLimit } from './util';

const iso = (v: FormDataEntryValue | null) => { const s = String(v ?? ''); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };

function readShow(form: FormData, path: string) {
  const kind = String(form.get('kind'));
  const name = text(form.get('name'), 100), venue = text(form.get('venue'), 100), city = text(form.get('city'), 60);
  const starts_on = iso(form.get('starts_on')), ends = iso(form.get('ends_on'));
  const doors = String(form.get('doors') ?? '');
  if (name.length < 2) back(path, 'Give the show a name, like the tour or event name.');
  if (!starts_on) back(path, 'Add the date.');
  if (!venue || city.length < 2) back(path, 'Add the venue and the city.');
  if (ends && ends < starts_on!) back(path, 'The end date can’t be before the start date.');
  return {
    kind: kind in KINDS ? kind : 'concert', name, venue, city, starts_on: starts_on!,
    ends_on: ends && ends !== starts_on ? ends : null,
    doors: /^([01]\d|2[0-3]):[0-5]\d$/.test(doors) ? doors : '',
    lineup: parseLineup(String(form.get('lineup') ?? '')),
    address: text(form.get('address'), 140), notes: text(form.get('notes'), 600),
  };
}

async function poster(s: Awaited<ReturnType<typeof db>>, userId: string, form: FormData, path: string) {
  try { return await uploadPhoto(s, userId, form.getAll('photos')[0] ?? null); } catch (e) { back(path, (e as Error).message); }
}

export async function postShow(form: FormData) {
  const path = '/shows/new';
  const user = await requireUser(path);
  const sh = readShow(form, path);
  if (sh.starts_on < todayISO() && !(sh.ends_on && sh.ends_on >= todayISO())) back(path, 'That date has passed. Add upcoming shows only.');
  const s = await db();
  if (await overLimit(s, 'shows', 'created_by', user.id, 8)) back(path, 'You’ve added a lot of shows in the last hour. Try again later.');
  // Same date + same city + same venue or name = almost certainly already listed.
  const { data: dupes } = await s.from('shows').select('id,name,venue').eq('starts_on', sh.starts_on).ilike('city', sh.city).eq('status', 'listed').limit(10);
  const same = (dupes ?? []).find((d: { name: string; venue: string }) => d.venue.toLowerCase() === sh.venue.toLowerCase() || d.name.toLowerCase() === sh.name.toLowerCase());
  if (same) back(`/shows/${same.id}`, 'That show is already listed. Here it is. Mark yourself going below.');
  const url = await poster(s, user.id, form, path);
  const { data, error } = await s.from('shows').insert({ created_by: user.id, ...sh, poster_url: url ?? null }).select('id').single();
  if (error) back(path, friendly(error));
  await s.from('show_going').insert({ show_id: data.id, user_id: user.id, can_grab: form.get('can_grab') === 'on' });
  await pushGoingToPitlog(user.id, data.id).catch(() => {});
  const artists = sh.lineup.length ? sh.lineup : [sh.name];
  await alertFollowers(artists, user.id, { title: `New show: ${sh.name}`, body: `${sh.venue}, ${sh.city} · ${dateRange(sh)}. See who’s going and what merch people want.`, link: `/shows/${data.id}` });
  revalidatePath('/shows');
  redirect(`/shows/${data.id}?m=${encodeURIComponent('Show added. You’re marked going.')}`);
}

export async function updateShow(showId: string, form: FormData) {
  const path = `/shows/${showId}/edit`;
  const user = await requireUser(path);
  const sh = readShow(form, path);
  const s = await db();
  const { data: cur } = await s.from('shows').select('created_by,poster_url').eq('id', showId).maybeSingle();
  if (!cur || cur.created_by !== user.id) back(`/shows/${showId}`, 'Only the person who listed this show can edit it.');
  const fresh = await poster(s, user.id, form, path);
  const keep = form.get('keep_poster') === 'on' ? cur.poster_url : null;
  const { error } = await s.from('shows').update({ ...sh, poster_url: fresh ?? keep }).eq('id', showId);
  if (error) back(path, friendly(error));
  back(`/shows/${showId}`, 'Show updated.', 'm');
}

export async function setShowCancelled(showId: string, cancelled: boolean) {
  const path = `/shows/${showId}`;
  const user = await requireUser(path);
  const s = await db();
  const { data, error } = await s.from('shows').update({ status: cancelled ? 'cancelled' : 'listed' }).eq('id', showId).eq('created_by', user.id).select('id').maybeSingle();
  if (error || !data) back(path, 'Only the person who listed this show can change it.');
  back(path, cancelled ? 'Marked cancelled. People going can still see it.' : 'Back on the circuit.', 'm');
}

/** mode: going (just attending), grab (attending and open to grabbing merch for others), off (not going). */
export async function setGoing(showId: string, mode: 'going' | 'grab' | 'off', returnTo: string) {
  const user = await requireUser(returnTo);
  const s = await db();
  if (mode === 'off') {
    await s.from('show_going').delete().eq('show_id', showId).eq('user_id', user.id);
    await pushNotGoingToPitlog(user.id, showId).catch(() => {});
    back(returnTo, 'Removed from your shows.', 'm');
  }
  const can_grab = mode === 'grab';
  const { data: cur } = await s.from('show_going').select('can_grab').eq('show_id', showId).eq('user_id', user.id).maybeSingle();
  const { error } = cur
    ? await s.from('show_going').update({ can_grab }).eq('show_id', showId).eq('user_id', user.id)
    : await s.from('show_going').insert({ show_id: showId, user_id: user.id, can_grab });
  if (error) back(returnTo, friendly(error, 'That show isn’t open for RSVPs.'));
  if (!cur) await pushGoingToPitlog(user.id, showId).catch(() => {});
  back(returnTo, can_grab ? 'You’re going and listed as a hero who can grab merch.' : 'You’re going. It’s on your profile and My Pass.', 'm');
}

export async function addBoothPhotos(showId: string, form: FormData) {
  const path = `/shows/${showId}`;
  const user = await requireUser(path);
  const s = await db();
  const { count } = await s.from('show_photos').select('id', { count: 'exact', head: true }).eq('show_id', showId).eq('user_id', user.id);
  const room = Math.max(0, 6 - (count ?? 0));
  if (!room) back(path, 'You’ve added 6 booth photos to this show already.');
  const urls: string[] = [];
  try { for (const f of form.getAll('photos')) { if (urls.length >= room) break; const u = await uploadPhoto(s, user.id, f); if (u) urls.push(u); } }
  catch (e) { back(path, (e as Error).message); }
  if (!urls.length) back(path, 'Pick a photo first.');
  const { error } = await s.from('show_photos').insert(urls.map((url) => ({ show_id: showId, user_id: user.id, url })));
  if (error) back(path, friendly(error, 'Booth photos can only be added to listed shows.'));
  back(path, urls.length === 1 ? 'Booth photo added.' : `${urls.length} booth photos added.`, 'm');
}

export async function removeBoothPhoto(showId: string, photoId: string) {
  const path = `/shows/${showId}`;
  await requireUser(path);
  const s = await db();
  const { data } = await s.from('show_photos').delete().eq('id', photoId).select('id').maybeSingle();
  back(path, data ? 'Photo removed.' : 'Only the person who added it can remove it.', data ? 'm' : 'e');
}
