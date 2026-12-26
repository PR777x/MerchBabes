import 'server-only';
import { safePath } from '@/lib/path';
import { admin } from '@/lib/supabase/admin';
import { env } from '@/lib/env';
import { pushTo } from '@/lib/push';
import { emailHtml, kickerFor } from '@/lib/emailHtml';
import { prefFor, type Cat } from '@/lib/prefs';
import { unsubHeaders, unsubUrl } from '@/lib/unsub';
import { prefsOf, insertNotices } from '@/lib/prefsServer';

/*
 * Every notice lands in the in-app bell (the notifications table), then goes out by phone alert and/or
 * a branded email, as the person chose for its category in Settings → Notifications (email needs Resend:
 * RESEND_API_KEY + EMAIL_FROM).
 * Failures are logged, never thrown, so a bad setup can't break a payment or an order.
 * Before the notifications table exists, the in-app insert simply fails quietly.
 */
type Note = { subject: string; body: string; path: string; cta: string; cat?: Cat | 'admin' };

/** Which category a notice belongs to, from its wording, when the caller didn't say. */
const catOf = (n: Note): Cat | 'admin' => n.cat ?? (/^New message/i.test(n.subject) ? 'messages' : /asked you|Can’t grab it this time|They’ll try to grab/i.test(n.subject) ? 'asks' : 'deals');

const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').slice(0, 140);

async function send(to: string, n: Note, userId: string, cat: Cat | 'admin') {
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM;
  if (!key || !from) return;
  const unsub = cat === 'admin' ? undefined : unsubUrl(userId, cat);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from, to: [to], subject: oneLine(n.subject),
      ...(unsub ? { headers: unsubHeaders(userId, cat as Cat) } : {}),
      text: `${n.body}\n\n${n.cta}: ${env.siteUrl}${n.path}\n\nMerchBabes · You get these emails for activity on your listings and deals.${unsub ? `\nUnsubscribe: ${unsub}` : ''}`,
      html: emailHtml({ site: env.siteUrl, kicker: kickerFor(n.path), title: oneLine(n.subject), body: n.body, cta: n.cta, url: `${env.siteUrl}${n.path}`,
        footer: 'You get these emails for activity on your listings and deals.', footerLink: { text: 'Choose what you get', url: `${env.siteUrl}/me/settings#notifications` }, unsub }),
    }),
    cache: 'no-store',
  });
  if (!res.ok) console.error('email failed', res.status, (await res.text()).slice(0, 300));
}

const emailOn = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export async function notify(userId: string | null | undefined, note: Note) {
  if (!userId) return;
  const n = { ...note, path: safePath(note.path) }; // the email joins this onto the site address
  const cat = catOf(n);
  const pref = cat === 'admin' ? { p: true, e: true, off: false } : prefFor((await prefsOf([userId])).get(userId), cat);
  if (pref.off) return; // switched off entirely (the database skips the bell row too)
  const mail = pref.e && emailOn();
  // emailed = true when it's emailed right now, so the morning email doesn't repeat it.
  try {
    await insertNotices([{ user_id: userId, title: oneLine(n.subject).slice(0, 160), body: n.body.slice(0, 400), link: n.path.startsWith('/') ? n.path : '/', category: cat, emailed: mail || cat === 'deals' || cat === 'messages' || cat === 'asks' }]);
  } catch (e) { console.error('in-app notify failed', e); }
  if (pref.p) await pushTo([userId], { title: oneLine(n.subject), body: n.body, link: n.path });
  if (!mail) return;
  try {
    const { data } = await admin().auth.admin.getUserById(userId);
    if (data?.user?.email) await send(data.user.email, n, userId, cat);
  } catch (e) { console.error('notify failed', e); }
}

export async function notifyAdmins(n: Note) {
  try {
    const { data } = await admin().from('profiles').select('id').eq('is_admin', true);
    for (const a of data ?? []) await notify(a.id, { ...n, cat: 'admin' });
  } catch (e) { console.error('notifyAdmins failed', e); }
}
