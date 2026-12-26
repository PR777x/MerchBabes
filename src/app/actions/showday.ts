'use server';
import { redirect } from 'next/navigation';
import { safePath } from '@/lib/path';
import { db, requireUser } from '@/lib/supabase/server';
import { admin, isSuspended } from '@/lib/supabase/admin';
import { notify } from '@/lib/notify';
import { text, toCents, usd } from '@/lib/format';
import { SIZES } from '@/components/ui';
import { back, friendly, overLimit, requireAdult } from './util';

const safe = safePath;

/* ---------- Merch table price board ---------- */
export async function addPrice(showId: string, returnTo: string, form: FormData) {
  const path = safe(returnTo, `/shows/${showId}`);
  const user = await requireUser(path);
  const item = text(form.get('item'), 80), cents = toCents(form.get('price')), note = text(form.get('note'), 80);
  if (item.length < 2) back(path, 'What’s the item? e.g. “Tour tee” or “Zip hoodie”.');
  if (!cents || cents < 100 || cents > 100000) back(path, 'Add the price on the table, like 45.');
  const s = await db();
  if (await overLimit(s, 'merch_prices', 'user_id', user.id, 30)) back(path, 'That’s a lot of prices in an hour. Try again later.');
  const { error } = await s.from('merch_prices').insert({ show_id: showId, user_id: user.id, item, price_cents: cents, note });
  if (error) back(path, friendly(error));
  back(path, `Added: ${item} · ${usd(cents!)}`, 'm');
}

export async function removePrice(priceId: string, returnTo: string) {
  const path = safe(returnTo, '/');
  await requireUser(path);
  const { data } = await (await db()).from('merch_prices').delete().eq('id', priceId).select('id').maybeSingle();
  back(path, data ? 'Price removed.' : 'Only the person who added it can remove it.', data ? 'm' : 'e');
}

export async function reportStock(showId: string, returnTo: string, form: FormData) {
  const path = safe(returnTo, `/shows/${showId}`);
  const user = await requireUser(path);
  const item = text(form.get('item'), 80), size = text(form.get('size'), 12), out = form.get('out') !== '0';
  if (item.length < 2) back(path, 'Which item?');
  const s = await db();
  if (await overLimit(s, 'stock_reports', 'user_id', user.id, 40)) back(path, 'That’s a lot of reports in an hour. Try again later.');
  const { error } = await s.from('stock_reports').insert({ show_id: showId, user_id: user.id, item, size, sold_out: out });
  if (error) back(path, /stock_reports/.test(error.message) ? 'Sold-out reports turn on after the latest database update.' : friendly(error));
  back(path, out ? `Marked sold out: ${item}${size ? ` · ${size}` : ''}` : `Marked back in stock: ${item}${size ? ` · ${size}` : ''}`, 'm');
}

/* ---------- Ask a hero ---------- */
export async function askHero(showId: string, heroId: string, form: FormData) {
  const path = `/shows/${showId}/ask?hero=${heroId}`;
  const user = await requireUser(path);
  await requireAdult(await db(), path);
  const item = text(form.get('item'), 120), size = String(form.get('size') ?? 'None'), note = text(form.get('note'), 400);
  const max = toCents(form.get('max'));
  if (item.length < 2) back(path, 'Say what you want them to grab.');
  if (max !== null && (max < 100 || max > 500000)) back(path, 'Set a max price between $1 and $5,000, or leave it blank.');
  const s = await db();
  if (await overLimit(s, 'hero_requests', 'fan_id', user.id, 10)) back(path, 'You’ve sent a lot of asks in the last hour. Try again later.');
  const { error } = await s.from('hero_requests').insert({ show_id: showId, fan_id: user.id, hero_id: heroId, item, size: SIZES.includes(size) ? size : 'None', max_cents: max, note })
  if (error) back(path, friendly(error, 'That hero isn’t taking asks for this show any more.'));
  const { data: sh } = await s.from('shows').select('name').eq('id', showId).maybeSingle();
  await notify(heroId, { subject: `A fan asked you: ${item}`, body: `For ${sh?.name ?? 'your show'}${max ? `, up to ${usd(max)}` : ''}${size !== 'None' ? `, size ${size}` : ''}.${note ? ` “${note}”` : ''} Say yes or no from My Pass.`, path: '/me#asks', cta: 'Answer' });
  redirect(`/shows/${showId}?m=${encodeURIComponent('Asked. They’ll get an alert, and you’ll hear back when they answer.')}`);
}

/** Hero says yes: the ask becomes a want tied to the show, and the hero goes straight to offering on it. */
export async function answerAsk(requestId: string, yes: boolean, returnTo: string) {
  const path = safe(returnTo, '/me#asks');
  const user = await requireUser(path);
  const svc = admin();
  const { data: r } = await svc.from('hero_requests').select('*').eq('id', requestId).maybeSingle();
  if (!r || r.hero_id !== user.id) back(path, 'That ask isn’t yours to answer.');
  if (r.status !== 'open') back(path, 'That ask was already answered or withdrawn.');
  if (await isSuspended(user.id)) back(path, 'Your account is suspended, so you can’t answer asks.');
  if (yes && await isSuspended(r.fan_id)) {
    await svc.from('hero_requests').update({ status: 'cancelled' }).eq('id', r.id).eq('status', 'open');
    back(path, 'That fan’s account is suspended, so the ask was closed.');
  }
  const { data: sh } = await svc.from('shows').select('id,name,lineup,starts_on,venue,city').eq('id', r.show_id).maybeSingle();
  if (!yes) {
    await svc.from('hero_requests').update({ status: 'declined' }).eq('id', r.id).eq('status', 'open');
    await notify(r.fan_id, { subject: `Can’t grab it this time: ${r.item}`, body: `The hero you asked for ${sh?.name ?? 'the show'} can’t grab it. Post a want so other heroes going can see it.`, path: `/wants/new?show_id=${r.show_id}`, cta: 'Post a want' });
    back(path, 'Declined. The fan was told.', 'm');
  }
  // Claim the ask first, so a double tap can't post the want twice.
  const { data: mine } = await svc.from('hero_requests').update({ status: 'accepted' }).eq('id', r.id).eq('status', 'open').select('id').maybeSingle();
  if (!mine) back(path, 'That ask was already answered or withdrawn.');
  const { data: w, error } = await svc.from('wants').insert({
    owner_id: r.fan_id, artist: (sh?.lineup?.[0] ?? sh?.name ?? 'Band').slice(0, 80), item: r.item, size: r.size || 'None', max_cents: r.max_cents,
    show_name: sh?.name ?? '', show_date: sh?.starts_on ?? null, venue: sh?.venue ?? '', city: sh?.city ?? '', show_id: r.show_id,
    notes: r.note ? `Asked a hero directly: ${r.note}`.slice(0, 600) : 'Asked a hero directly.',
  }).select('id').single();
  if (error || !w) { await svc.from('hero_requests').update({ status: 'open' }).eq('id', r.id).eq('status', 'accepted').is('want_id', null); back(path, 'That didn’t work. Try again.'); }
  await svc.from('hero_requests').update({ want_id: w.id }).eq('id', r.id);
  await notify(r.fan_id, { subject: `Yes! They’ll try to grab: ${r.item}`, body: `Your hero said yes for ${sh?.name ?? 'the show'}. Watch for their offer on your want and accept it to lock them in.`, path: `/wants/${w.id}`, cta: 'Open the want' });
  redirect(`/wants/${w.id}?m=${encodeURIComponent('Said yes. Make your offer below, and the fan accepts it to lock you in.')}`);
}

export async function cancelAsk(requestId: string) {
  const user = await requireUser('/me#asks');
  if (await isSuspended(user.id)) back('/me#asks', 'Your account is suspended, so you can’t change asks.');
  const { data } = await admin().from('hero_requests').update({ status: 'cancelled' }).eq('id', requestId).eq('fan_id', user.id).eq('status', 'open').select('id').maybeSingle();
  back('/me#asks', data ? 'Ask withdrawn.' : 'That ask was already answered.', data ? 'm' : 'e');
}
