import 'server-only';
import { admin } from '@/lib/supabase/admin';
import { env } from '@/lib/env';

/*
 * Plain-text transactional email through Resend (https://resend.com).
 * Optional: without RESEND_API_KEY and EMAIL_FROM nothing is sent and the app works as before.
 * Failures are logged, never thrown, so a bad email setup can't break a payment or an order.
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

export async function notify(userId: string | null | undefined, n: Note) {
  if (!userId) return;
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
