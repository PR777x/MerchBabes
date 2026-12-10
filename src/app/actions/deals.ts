'use server';
import { db, requireUser } from '@/lib/supabase/server';
import { notify } from '@/lib/notify';
import { uploadPhoto } from '@/lib/photos';
import { text } from '@/lib/format';
import { back, friendly } from './util';

const safe = (p: string, fallback: string) => (typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') ? p : fallback);
const before0013 = (e: { message?: string } | null) => !!e && /handoff_|photo_check|does not exist|schema cache/.test(e.message ?? '');

async function dealFor(orderId: string, path: string) {
  const user = await requireUser(path);
  const s = await db();
  const { data: o } = await s.from('orders').select('id,title,buyer_id,seller_id,mode,status').eq('id', orderId).maybeSingle();
  if (!o) back('/orders', 'Deal not found.');
  return { user, s, o: o as { id: string; title: string; buyer_id: string; seller_id: string; mode: string; status: string } };
}

/* ---------- Hand-off code: the hero types the fan's 4 digits in person, which completes the deal ---------- */
export async function enterHandoffCode(orderId: string, returnTo: string, form: FormData) {
  const path = safe(returnTo, `/orders/${orderId}`);
  const { s, o } = await dealFor(orderId, path);
  const code = String(form.get('code') ?? '').replace(/\D/g, '').slice(0, 4);
  if (code.length !== 4) back(path, 'The code is 4 digits. Ask the fan to open the deal on their phone.');
  const { data, error } = await s.rpc('handoff_with_code', { p_order: orderId, p_code: code });
  if (error) back(path, before0013(error) ? 'Hand-off codes turn on after the latest database update.' : friendly(error));
  if (data === 'no_code') back(path, 'The fan hasn’t opened their code yet. Ask them to open this deal on MerchBabes; the code is at the top.');
  if (data === 'locked') back(path, 'Too many wrong codes, so code entry is locked for this deal. Use “I handed it over” instead and the fan confirms.');
  if (data === 'wrong') back(path, 'That code doesn’t match. Check the 4 digits on the fan’s screen.');
  await notify(o.buyer_id, { subject: `Deal complete: ${o.title}`, body: 'Your hero entered your hand-off code, so the deal is done. You both earned reputation. Enjoy the merch.', path: `/orders/${orderId}`, cta: 'See the deal' });
  back(path, 'Code matched. Deal complete, and you both earned reputation.', 'm');
}

/* ---------- Photo check: the hero shows the actual item before paying for it ---------- */
export async function postPhotoCheck(orderId: string, form: FormData) {
  const path = `/orders/${orderId}`;
  const { user, s, o } = await dealFor(orderId, path);
  if (o.seller_id !== user.id) back(path, 'Only the hero sends a photo check.');
  let url: string | null = null;
  try { url = await uploadPhoto(s, user.id, form.getAll('photo')[0] ?? null); } catch (e) { back(path, (e as Error).message); }
  if (!url) back(path, 'Take or pick a photo of the item first.');
  const { error } = await s.from('photo_checks').insert({ order_id: orderId, author_id: user.id, photo_url: url, note: text(form.get('note'), 200) });
  if (error) back(path, before0013(error) ? 'Photo checks turn on after the latest database update.' : friendly(error, 'Photo checks work while the deal is being arranged.'));
  await notify(o.buyer_id, { subject: `Is this the one? ${o.title}`, body: 'Your hero sent a photo of the item before buying it. Tap to approve it or say it’s not the right one.', path: `${path}#photo-checks`, cta: 'Check the photo' });
  back(`${path}#photo-checks`, 'Photo sent. The fan gets an alert to approve it.', 'm');
}

export async function answerPhotoCheck(orderId: string, checkId: string, ok: boolean, form: FormData) {
  const path = `/orders/${orderId}`;
  const { s, o } = await dealFor(orderId, path);
  const note = text(form.get('note'), 200);
  const { error } = await s.rpc('answer_photo_check', { p_id: checkId, p_ok: ok, p_note: note });
  if (error) back(path, friendly(error));
  await notify(o.seller_id, {
    subject: ok ? `Approved: ${o.title}` : `Not that one: ${o.title}`,
    body: ok ? `The fan approved your photo. Go ahead and grab it.${note ? ` They said: “${note}”` : ''}` : `The fan says that’s not the right one.${note ? ` They said: “${note}”` : ''} Check the thread before buying.`,
    path: `${path}#photo-checks`, cta: 'See the deal',
  });
  back(`${path}#photo-checks`, ok ? 'Approved. Your hero gets an alert to grab it.' : 'Got it. Your hero gets an alert that it’s not the right one.', 'm');
}

/* ---------- Blocking ---------- */
export async function blockUser(otherId: string, returnTo: string) {
  const path = safe(returnTo, '/');
  const user = await requireUser(path);
  if (otherId === user.id) back(path, 'You can’t block yourself.');
  const { error } = await (await db()).from('blocks').insert({ blocker: user.id, blocked: otherId });
  if (error && error.code !== '23505') back(path, before0013(error) || /blocks/.test(error.message ?? '') ? 'Blocking turns on after the latest database update.' : friendly(error));
  back(path, 'Blocked. They can’t message you, offer on your wants, claim your drops or ask you to grab. Undo it in Settings.', 'm');
}

export async function unblockUser(otherId: string, returnTo: string) {
  const path = safe(returnTo, '/me/settings#blocked');
  const user = await requireUser(path);
  await (await db()).from('blocks').delete().eq('blocker', user.id).eq('blocked', otherId);
  back(path, 'Unblocked.', 'm');
}
