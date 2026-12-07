'use server';
import { db, requireUser } from '@/lib/supabase/server';
import { notify } from '@/lib/notify';
import { text } from '@/lib/format';
import { back, friendly } from './util';

export async function leaveReview(orderId: string, form: FormData) {
  const path = `/orders/${orderId}`;
  const user = await requireUser(path);
  const rating = form.get('rating') === 'down' ? 'down' : form.get('rating') === 'up' ? 'up' : null;
  if (!rating) back(path, 'Pick thumbs up or thumbs down.');
  const body = text(form.get('body'), 280);
  if (rating === 'down' && body.length < 10) back(path, 'Say what went wrong, in a sentence, so others know.');
  const s = await db();
  const { data: o } = await s.from('orders').select('buyer_id,seller_id,title,status').eq('id', orderId).maybeSingle();
  if (!o || o.status !== 'released') back(path, 'You can review once the deal is complete.');
  const subject = o.buyer_id === user.id ? o.seller_id : o.buyer_id;
  const { error } = await s.from('reviews').insert({ order_id: orderId, reviewer_id: user.id, subject_id: subject, rating, body });
  if (error) back(path, error.code === '23505' ? 'You already reviewed this deal.' : friendly(error));
  await notify(subject, { subject: `New review: ${o.title}`, body: rating === 'up' ? `You got a thumbs up${body ? `: “${body}”` : '.'}` : `You got a thumbs down: “${body}”`, path: path, cta: 'See it' });
  back(path, 'Thanks. Your review is on their profile.', 'm');
}
