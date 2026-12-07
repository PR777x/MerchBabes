import 'server-only';
import { admin } from '@/lib/supabase/admin';
import { env } from '@/lib/env';

/*
 * Every notice lands in the in-app bell (the notifications table) and, when Resend is set up
 * (RESEND_API_KEY + EMAIL_FROM), also goes out as a plain-text email.
 * Failures are logged, never thrown, so a bad setup can't break a payment or an order.
 * Before the notifications table exists, the in-app insert simply fails quietly.
 */
type Note = { subject: string; body: string; path: string; cta: string };

const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').slice(0, 140);

async function send(to: string, n: Note) {
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM;
  if (!key || !from) return;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from, to: [to], subject: oneLine(n.subject),
      text: `${n.body}\n\n${n.cta}: ${env.siteUrl}${n.path}\n\nMerchBabes · You get these emails for activity on your listings and orders.`,
    }),
    cache: 'no-store',
  });
  if (!res.ok) console.error('email failed', res.status, (await res.text()).slice(0, 300));
}

async function inApp(userId: string, n: Note) {
  const { error } = await admin().from('notifications').insert({
    user_id: userId, title: oneLine(n.subject).slice(0, 160), body: n.body.slice(0, 400), link: n.path.startsWith('/') ? n.path : '/',
  });
  if (error && error.code !== '42P01' && !/notifications/.test(error.message)) console.error('in-app notify failed', error.message);
}

export async function notify(userId: string | null | undefined, n: Note) {
  if (!userId) return;
  try { await inApp(userId, n); } catch (e) { console.error('in-app notify failed', e); }
  try {
    const { data } = await admin().auth.admin.getUserById(userId);
    if (data?.user?.email) await send(data.user.email, n);
  } catch (e) { console.error('notify failed', e); }
}

export async function notifyAdmins(n: Note) {
  try {
    const { data } = await admin().from('profiles').select('id').eq('is_admin', true);
    for (const a of data ?? []) await notify(a.id, n);
  } catch (e) { console.error('notifyAdmins failed', e); }
}
