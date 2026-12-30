'use server';
import { redirect } from 'next/navigation';
import { safePath } from '@/lib/path';
import { revalidatePath } from 'next/cache';
import { db, requireUser } from '@/lib/supabase/server';
import { uploadPhoto } from '@/lib/photos';
import { text, toCents } from '@/lib/format';
import { back, friendly, overLimit, requireAdult } from './util';
import { paymentsOn } from '@/lib/settings';
import { notify } from '@/lib/notify';
import { alertNewDrop, alertNewWant } from '@/lib/alerts';
import { usd } from '@/lib/format';

const SIZES = ['None','XXS','XS','S','M','L','XL','2XL','3XL','4XL','One Size','Custom'];
const date = (v: FormDataEntryValue | null) => { const s = String(v ?? ''); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };

// ---------- wants ----------
function readWant(form: FormData, path: string) {
  const artist = text(form.get('artist'), 80), item = text(form.get('item'), 120);
  if (!artist || !item) back(path, 'Add the artist and the item.');
  const maxRaw = String(form.get('max') ?? '').trim();
  const max = maxRaw ? toCents(maxRaw) : null;
  if (maxRaw && !max) back(path, 'Enter your max price as a dollar amount, like 85.');
  const size = SIZES.includes(String(form.get('size'))) ? String(form.get('size')) : 'None';
  return {
    artist, item, size, max_cents: max, show_name: text(form.get('show'), 100), show_date: date(form.get('date')),
    venue: text(form.get('venue'), 100), city: text(form.get('city'), 60), notes: text(form.get('notes'), 600),
  };
}

type ShowBits = { show_name: string; show_date: string | null; venue: string; city: string };
/** When the form tied this listing to a listed show, copy that show's details and keep the link. */
async function tieShow<T extends ShowBits>(s: Awaited<ReturnType<typeof db>>, form: FormData, row: T): Promise<T & { show_id?: string | null }> {
  if (!form.has('show_id')) return row; // picker not shown (no listed shows yet)
  const id = String(form.get('show_id') ?? '');
  if (!/^[0-9a-f-]{36}$/.test(id)) return { ...row, show_id: null };
  const { data: sh } = await s.from('shows').select('id,name,starts_on,venue,city').eq('id', id).neq('status', 'removed').maybeSingle();
  if (!sh) return { ...row, show_id: null };
  return { ...row, show_id: sh.id, show_name: sh.name, show_date: sh.starts_on, venue: sh.venue, city: sh.city };
}

/** Uploads new photos from the form (already resized in the browser), up to `room` of them. */
async function newPhotos(s: Awaited<ReturnType<typeof db>>, userId: string, form: FormData, path: string, room: number) {
  const urls: string[] = [];
  try {
    for (const f of form.getAll('photos')) { if (urls.length >= room) break; const u = await uploadPhoto(s, userId, f); if (u) urls.push(u); }
  } catch (e) { back(path, (e as Error).message); }
  return urls;
}

export async function postWant(form: FormData) {
  const user = await requireUser('/wants/new');
  const s = await db();
  await requireAdult(s, '/wants/new');
  const w = await tieShow(s, form, readWant(form, '/wants/new'));
  if (await overLimit(s, 'wants', 'owner_id', user.id, 10)) back('/wants/new', 'You’ve posted a lot in the last hour. Try again later.');
  const { data: dup } = await s.from('wants').select('id').eq('owner_id', user.id).eq('status', 'open').ilike('artist', w.artist).ilike('item', w.item).limit(1);
  if (dup?.length) back(`/wants/${dup[0].id}`, 'You already have an open want for this item.');
  const [photo] = await newPhotos(s, user.id, form, '/wants/new', 1);
  const { data, error } = await s.from('wants').insert({ owner_id: user.id, ...w, photo_url: photo ?? null }).select('id').single();
  if (error) back('/wants/new', friendly(error));
  await alertNewWant({ id: data.id, artist: w.artist, item: w.item, size: w.size, max_cents: w.max_cents, show_id: w.show_id, show_name: w.show_name, city: w.city }, user.id);
  revalidatePath('/');
  redirect(`/wants/${data.id}?m=${encodeURIComponent('Your want is on the board.')}`);
}

export async function updateWant(wantId: string, form: FormData) {
  const path = `/wants/${wantId}/edit`;
  const user = await requireUser(path);
  const s = await db();
  const { data: cur } = await s.from('wants').select('owner_id,status,photo_url').eq('id', wantId).maybeSingle();
  if (!cur || cur.owner_id !== user.id) back(`/wants/${wantId}`, 'Only the fan who posted this can edit it.');
  if (!['open', 'cancelled'].includes(cur.status)) back(`/wants/${wantId}`, 'A want can’t be edited once a hero is locked in.');
  const w = await tieShow(s, form, readWant(form, path));
  const keep = form.getAll('keep').map(String).filter((u) => u === cur.photo_url);
  const [fresh] = await newPhotos(s, user.id, form, path, 1);
  const { error } = await s.from('wants').update({ ...w, photo_url: fresh ?? keep[0] ?? null }).eq('id', wantId);
  if (error) back(path, friendly(error));
  revalidatePath('/');
  back(`/wants/${wantId}`, 'Want updated.', 'm');
}

export async function setWantStatus(wantId: string, status: 'open' | 'cancelled', returnTo: string) {
  const to = safePath(returnTo, `/wants/${wantId}`);
  await requireUser(to);
  const s = await db();
  const { error } = await s.from('wants').update({ status }).eq('id', wantId);
  if (error) back(to, friendly(error));
  back(to, status === 'open' ? 'Want reopened.' : 'Want closed.', 'm');
}

export async function makeOffer(wantId: string, form: FormData) {
  const user = await requireUser(`/wants/${wantId}`);
  await requireAdult(await db(), `/wants/${wantId}`);
  const price = toCents(form.get('price'));
  if (!price) back(`/wants/${wantId}`, 'Enter your price as a dollar amount.');
  const s = await db();
  const { data: now } = await s.from('wants').select('status').eq('id', wantId).maybeSingle();
  if (now && now.status !== 'open') back(`/wants/${wantId}`, now.status === 'fulfilled' ? 'This want was just fulfilled, so there’s nothing left to grab.' : 'This want isn’t open any more.');
  if (await paymentsOn()) {
    const { data: me } = await s.from('profiles').select('payouts_ready').eq('id', user.id).single();
    if (!me?.payouts_ready) back(`/me`, 'Set up payouts before you offer to grab. That’s how you get paid.');
  }
  if (await overLimit(s, 'offers', 'hero_id', user.id, 30)) back(`/wants/${wantId}`, 'You’ve sent a lot of offers in the last hour. Try again later.');
  const { error } = await s.from('offers').insert({ want_id: wantId, hero_id: user.id, price_cents: price, note: text(form.get('note'), 200) });
  if (error) back(`/wants/${wantId}`, error.code === '23505' ? 'You already have an offer on this want.' : friendly(error));
  const { data: w } = await s.from('wants').select('owner_id,artist,item').eq('id', wantId).maybeSingle();
  if (w) await notify(w.owner_id, { subject: `New offer: ${w.artist} — ${w.item}`, body: `A hero offered to grab your ${w.artist} ${w.item} for ${usd(price)}.`, path: `/wants/${wantId}`, cta: 'See the offer' });
  back(`/wants/${wantId}`, 'Offer sent. The fan will see it now.', 'm');
}

export async function setOfferStatus(wantId: string, offerId: string, status: 'withdrawn' | 'declined') {
  await requireUser(`/wants/${wantId}`);
  const s = await db();
  const { data, error } = await s.from('offers').update({ status }).eq('id', offerId).select('id,hero_id').maybeSingle();
  if (error || !data) back(`/wants/${wantId}`, friendly(error, 'That offer can’t be changed anymore.'));
  if (status === 'declined') await notify(data.hero_id, { subject: 'Offer declined', body: 'The fan passed on your offer. The want may still be open if you want to try a different price.', path: `/wants/${wantId}`, cta: 'See the want' });
  back(`/wants/${wantId}`, status === 'withdrawn' ? 'Offer withdrawn.' : 'Offer declined.', 'm');
}

export async function acceptOffer(wantId: string, offerId: string) {
  await requireUser(`/wants/${wantId}`);
  const s = await db();
  const { data: orderId, error } = await s.rpc('accept_offer', { p_offer: offerId });
  if (error) back(`/wants/${wantId}`, friendly(error));
  const { data: o } = await s.from('orders').select('*').eq('id', orderId).single();
  const direct = o?.mode === 'direct';
  await notify(o?.seller_id, direct
    ? { subject: `Offer accepted: ${o?.title}`, body: `Your offer was accepted. Agree on payment and handoff with the fan in the deal thread.`, path: `/orders/${orderId}`, cta: 'Open the deal' }
    : { subject: `Offer accepted: ${o?.title}`, body: `Your offer was accepted. Wait for the fan to pay before you buy anything. Once it’s paid, you’ll get another notice.`, path: `/orders/${orderId}`, cta: 'Open the order' });
  redirect(`/orders/${orderId}?m=${encodeURIComponent(direct ? 'Hero locked in. Work out payment and the handoff in the thread below.' : 'Hero locked in. Add your shipping address and pay to start the run.')}`);
}

// ---------- drops ----------
function readDrop(form: FormData, path: string) {
  const artist = text(form.get('artist'), 80), item = text(form.get('item'), 120);
  const price = toCents(form.get('price'));
  const qty = Math.min(50, Math.max(1, parseInt(String(form.get('qty') ?? '1'), 10) || 1));
  if (!artist || !item) back(path, 'Add the artist and the item.');
  if (!price) back(path, 'Set a price as a dollar amount.');
  return {
    availability: form.get('availability') === 'in_hand' ? 'in_hand' : 'planned',
    artist, item, price_cents: price, qty, accept_offers: form.get('accept_offers') === 'on',
    sizes: form.getAll('sizes').map(String).filter((x) => SIZES.includes(x)).slice(0, 12),
    show_name: text(form.get('show'), 100), show_date: date(form.get('date')),
    venue: text(form.get('venue'), 100), city: text(form.get('city'), 60), notes: text(form.get('notes'), 600),
  };
}

export async function postDrop(form: FormData) {
  const user = await requireUser('/drops/new');
  const s = await db();
  await requireAdult(s, '/drops/new');
  const dr = await tieShow(s, form, readDrop(form, '/drops/new'));
  if (await paymentsOn()) {
    const { data: me } = await s.from('profiles').select('payouts_ready').eq('id', user.id).single();
    if (!me?.payouts_ready) back('/me/settings#payouts', 'Set up payouts before you post a drop. That’s how you get paid.');
  }
  if (await overLimit(s, 'drops', 'hero_id', user.id, 10)) back('/drops/new', 'You’ve posted a lot in the last hour. Try again later.');
  const photos = await newPhotos(s, user.id, form, '/drops/new', 3);
  const { data, error } = await s.from('drops').insert({ hero_id: user.id, ...dr, photo_urls: photos }).select('id').single();
  if (error) back('/drops/new', friendly(error));
  await alertNewDrop({ id: data.id, artist: dr.artist, item: dr.item, price: usd(dr.price_cents), price_cents: dr.price_cents, sizes: dr.sizes, show_name: dr.show_name, city: dr.city }, user.id);
  revalidatePath('/');
  redirect(`/drops/${data.id}?m=${encodeURIComponent('Your drop is live.')}`);
}

export async function updateDrop(dropId: string, form: FormData) {
  const path = `/drops/${dropId}/edit`;
  const user = await requireUser(path);
  const s = await db();
  const { data: cur } = await s.from('drops').select('hero_id,status,qty,photo_urls').eq('id', dropId).maybeSingle();
  if (!cur || cur.hero_id !== user.id) back(`/drops/${dropId}`, 'Only the hero who posted this can edit it.');
  if (cur.status === 'removed') back(`/drops/${dropId}`, 'This drop was removed by the admin.');
  const dr = await tieShow(s, form, readDrop(form, path));
  const { data: left } = await s.rpc('drop_remaining', { p_drop: dropId });
  const reserved = cur.qty - ((left as number | null) ?? cur.qty);
  if (dr.qty < reserved) back(path, `${reserved} already reserved, so the quantity can’t go below ${reserved}.`);
  const existing = (cur.photo_urls as string[]) ?? [];
  const keep = form.getAll('keep').map(String).filter((u) => existing.includes(u));
  const fresh = await newPhotos(s, user.id, form, path, 3 - keep.length);
  const { error } = await s.from('drops').update({ ...dr, photo_urls: [...keep, ...fresh].slice(0, 3) }).eq('id', dropId);
  if (error) back(path, friendly(error));
  revalidatePath('/');
  back(`/drops/${dropId}`, 'Drop updated.', 'm');
}

export async function setDropStatus(dropId: string, status: 'available' | 'closed', returnTo: string) {
  const to = safePath(returnTo, `/drops/${dropId}`);
  await requireUser(to);
  const s = await db();
  const { error } = await s.from('drops').update({ status }).eq('id', dropId);
  if (error) back(to, friendly(error));
  back(to, status === 'closed' ? 'Drop closed.' : 'Drop reopened.', 'm');
}

export async function claimDrop(dropId: string, form: FormData) {
  const user = await requireUser(`/drops/${dropId}`);
  const s = await db();
  await requireAdult(s, `/drops/${dropId}`);
  const { data: d } = await s.from('drops').select('price_cents,accept_offers').eq('id', dropId).maybeSingle();
  if (!d) back('/', 'That drop isn’t available.');
  if (await overLimit(s, 'claims', 'fan_id', user.id, 30)) back(`/drops/${dropId}`, 'You’ve sent a lot of claims in the last hour. Try again later.');
  const price = d.accept_offers ? toCents(form.get('price')) : d.price_cents;
  if (!price) back(`/drops/${dropId}`, 'Enter your price as a dollar amount.');
  const { error } = await s.from('claims').insert({ drop_id: dropId, fan_id: user.id, size: text(form.get('size'), 12), price_cents: price, note: text(form.get('note'), 200) });
  if (error) back(`/drops/${dropId}`, error.code === '23505' ? 'You already have a claim on this drop.' : friendly(error, 'That claim wasn’t accepted. Check the size and price.'));
  const { data: dd } = await s.from('drops').select('hero_id,artist,item').eq('id', dropId).maybeSingle();
  if (dd) await notify(dd.hero_id, { subject: `New claim: ${dd.artist} — ${dd.item}`, body: `A fan claimed your ${dd.artist} ${dd.item} at ${usd(price)}.`, path: `/drops/${dropId}`, cta: 'Review the claim' });
  back(`/drops/${dropId}`, 'Claim sent. The hero will see it now.', 'm');
}

export async function setClaimStatus(dropId: string, claimId: string, status: 'withdrawn' | 'declined') {
  await requireUser(`/drops/${dropId}`);
  const s = await db();
  const { data, error } = await s.from('claims').update({ status }).eq('id', claimId).select('id,fan_id').maybeSingle();
  if (error || !data) back(`/drops/${dropId}`, friendly(error, 'That claim can’t be changed anymore.'));
  if (status === 'declined') await notify(data.fan_id, { subject: 'Claim declined', body: 'The hero passed on your claim. Check the drop for other sizes or units.', path: `/drops/${dropId}`, cta: 'See the drop' });
  back(`/drops/${dropId}`, status === 'withdrawn' ? 'Claim withdrawn.' : 'Claim declined.', 'm');
}

export async function acceptClaim(dropId: string, claimId: string) {
  await requireUser(`/drops/${dropId}`);
  const s = await db();
  const { data: orderId, error } = await s.rpc('accept_claim', { p_claim: claimId });
  if (error) back(`/drops/${dropId}`, friendly(error));
  const { data: o } = await s.from('orders').select('*').eq('id', orderId).single();
  const direct = o?.mode === 'direct';
  await notify(o?.buyer_id, direct
    ? { subject: `Claim accepted: ${o?.title}`, body: `The hero accepted your claim. Agree on payment and handoff in the deal thread.`, path: `/orders/${orderId}`, cta: 'Open the deal' }
    : { subject: `Claim accepted: ${o?.title}`, body: `The hero accepted your claim. Add your address and pay within 48 hours, or it goes back on the board.`, path: `/orders/${orderId}`, cta: 'Pay now' });
  redirect(`/orders/${orderId}?m=${encodeURIComponent(direct ? 'Reserved. Work out payment and the handoff with the fan in the thread below.' : 'Reserved. The fan has 48 hours to pay.')}`);
}

// ---------- threads ----------
export async function postMessage(kind: 'want' | 'drop' | 'order', threadId: string, returnToRaw: string, form: FormData) {
  // This address goes into the other person's email, so it has to be the thread's own page.
  const returnTo = safePath(returnToRaw, { want: `/wants/${threadId}`, drop: `/drops/${threadId}`, order: `/orders/${threadId}` }[kind] ?? '/');
  const user = await requireUser(returnTo);
  const body = text(form.get('body'), 600);
  if (!body) back(returnTo, 'Write a message first.');
  const s = await db();
  if (await overLimit(s, 'messages', 'author_id', user.id, 60)) back(returnTo, 'You’re sending messages too fast. Wait a few minutes.');
  const { error } = await s.from('messages').insert({ thread_kind: kind, thread_id: threadId, author_id: user.id, body });
  if (error) back(returnTo, friendly(error, 'Only people on this listing can post in its thread.'));
  if (kind === 'order') {
    const { data: o } = await s.from('orders').select('buyer_id,seller_id,title').eq('id', threadId).single();
    if (o) await notify(o.buyer_id === user.id ? o.seller_id : o.buyer_id, { subject: `New message: ${o.title}`, body: body.slice(0, 300), path: returnTo, cta: 'Reply' });
  } else {
    // Listing threads: tell the listing owner, plus anyone else who has already posted there.
    const { data: l } = kind === 'want'
      ? await s.from('wants').select('owner_id,artist,item').eq('id', threadId).maybeSingle()
      : await s.from('drops').select('owner_id:hero_id,artist,item').eq('id', threadId).maybeSingle();
    const { data: others } = await s.from('messages').select('author_id').eq('thread_kind', kind).eq('thread_id', threadId).limit(200);
    const to = new Set<string>([l?.owner_id, ...(others ?? []).map((m: { author_id: string }) => m.author_id)].filter(Boolean) as string[]);
    to.delete(user.id);
    for (const id of Array.from(to).slice(0, 10)) await notify(id, { subject: `New message: ${l?.artist ?? ''} — ${l?.item ?? ''}`, body: body.slice(0, 300), path: returnTo, cta: 'Reply' });
  }
  redirect(returnTo + '#thread');
}

// ---------- profile ----------

// ---------- first sign-in ----------
export async function saveWelcome(next: string, form: FormData) {
  const user = await requireUser('/welcome');
  const handle = String(form.get('handle') ?? '').trim().toLowerCase();
  const back_ = `/welcome?next=${encodeURIComponent(next)}`;
  if (!/^[a-z0-9_]{3,24}$/.test(handle)) back(back_, 'Handles are 3–24 characters: letters, numbers and underscores.');
  if (/^fan_[0-9a-f]{12}$/.test(handle)) back(back_, 'Pick your own handle.');
  const display = text(form.get('display_name'), 60);
  if (!display) back(back_, 'Add the name people will see.');
  if (form.get('adult') !== 'on') back(back_, 'MerchBabes is for people 18 and older. Tick the box to confirm.');
  const s = await db();
  const { error } = await s.from('profiles').update({ handle, display_name: display, home_metro: text(form.get('home_metro'), 60), bio: text(form.get('bio'), 200) }).eq('id', user.id);
  if (error) back(back_, error.code === '23505' ? 'That handle is taken. Try another.' : friendly(error));
  await s.rpc('confirm_adult', {}); // the form's required "I'm 18 or older" box; quietly skipped before SQL 0018
  // Optional starter follows: "Ghost, Spiritbox" → up to 10 bands. Ignored if follows aren't set up yet.
  const bands = [...new Map(String(form.get('bands') ?? '').split(/[,\n]/).map((b) => b.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80)).filter(Boolean).map((b) => [b.toLowerCase(), b] as const)).values()].slice(0, 10);
  if (bands.length) await s.from('follows').insert(bands.map((artist) => ({ user_id: user.id, artist })));
  const dest = safePath(next);
  redirect(`${dest}${dest.includes('?') ? '&' : '?'}m=${encodeURIComponent(`Welcome, ${display}.`)}`);
}

// ---------- want rollover: keep a want alive after its show passes ----------
const todayET = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

/** The next listed date for a band, preferring one near the fan (same city, then their home metro). */
async function nextDateFor(s: Awaited<ReturnType<typeof db>>, artist: string, near: string[]) {
  const key = artist.trim().toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data } = await s.from('shows').select('id,name,starts_on,venue,city').eq('status', 'listed').like('lineup_key', `%|${key}|%`).gte('starts_on', todayET()).order('starts_on').limit(60);
  const list = (data ?? []) as { id: string; name: string; starts_on: string; venue: string; city: string }[];
  const city = (c: string) => c.split(',')[0].trim().toLowerCase();
  for (const n of near.filter(Boolean).map(city)) { const hit = list.find((x) => city(x.city) === n); if (hit) return hit; }
  return list[0] ?? null;
}

export async function rolloverWant(wantId: string, mode: 'next' | 'any') {
  const path = `/wants/${wantId}`;
  const user = await requireUser(path);
  const s = await db();
  const { data: w } = await s.from('wants').select('id,owner_id,status,artist,item,size,max_cents,city').eq('id', wantId).maybeSingle();
  if (!w || w.owner_id !== user.id) back(path, 'Only the fan who posted this can move it.');
  if (w.status !== 'open' && w.status !== 'cancelled') back(path, 'This want can’t be moved now.');
  let patch: Record<string, unknown>;
  if (mode === 'next') {
    const { data: me } = await s.from('profiles').select('home_metro').eq('id', user.id).maybeSingle();
    const sh = await nextDateFor(s, w.artist, [w.city, (me as { home_metro?: string } | null)?.home_metro ?? '']);
    if (!sh) back(path, `No upcoming ${w.artist} dates are listed yet. Try “Any show on this tour” instead.`);
    patch = { show_id: sh.id, show_name: sh.name, show_date: sh.starts_on, venue: sh.venue, city: sh.city, status: 'open' };
  } else {
    patch = { show_id: null, show_name: '', show_date: null, venue: '', status: 'open' };
  }
  const { error } = await s.from('wants').update(patch).eq('id', wantId);
  if (error) back(path, friendly(error));
  await alertNewWant({ id: w.id, artist: w.artist, item: w.item, size: w.size, max_cents: w.max_cents, show_id: (patch.show_id as string | null) ?? null, show_name: String(patch.show_name ?? ''), city: String(patch.city ?? w.city ?? '') }, user.id);
  revalidatePath('/');
  back(path, mode === 'next' ? `Moved to ${patch.show_name} on ${patch.show_date}. Heroes going there were alerted.` : 'Now open for any show on the tour. Heroes at any date can offer.', 'm');
}
