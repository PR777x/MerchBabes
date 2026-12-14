'use server';
import { unsubHeaders, unsubUrl } from '@/lib/unsub';
import { requireUser } from '@/lib/supabase/server';
import { admin, isAdmin } from '@/lib/supabase/admin';
import { pushTo } from '@/lib/push';
import { emailHtml } from '@/lib/emailHtml';
import { env } from '@/lib/env';
import { text } from '@/lib/format';
import { back } from './util';
import { insertNotices, wanting } from '@/lib/prefsServer';

async function requireAdmin(path = '/admin') {
  const user = await requireUser(path);
  if (!(await isAdmin(user.id))) back('/', 'Admins only.');
  return user;
}
const safe = (p: string, fallback: string) => (typeof p === 'string' && p.startsWith('/admin') ? p : fallback);
const linkOk = (l: string) => (l === '' || l.startsWith('/') || l.startsWith('https://') ? l : '');

/* ---------- Banner for everyone ---------- */
export async function setBanner(form: FormData) {
  const path = '/admin?tab=tools#banner';
  await requireAdmin(path);
  const t = text(form.get('text'), 200), link = linkOk(text(form.get('link'), 300)), days = Math.min(Math.max(Number(form.get('days')) || 7, 1), 90);
  if (t.length < 3) back(path, 'Write the message first.');
  const { error } = await admin().from('site_banner').upsert({ id: 1, text: t, link, ends_at: new Date(Date.now() + days * 864e5).toISOString(), updated_at: new Date().toISOString() });
  if (error) back(path, /site_banner/.test(error.message) ? 'The banner turns on after SQL 0015.' : 'That didn’t save. Try again.');
  back(path, `Banner is up for ${days} day${days === 1 ? '' : 's'}.`, 'm');
}

export async function clearBanner() {
  const path = '/admin?tab=tools#banner';
  await requireAdmin(path);
  await admin().from('site_banner').upsert({ id: 1, text: '', link: '', ends_at: null, updated_at: new Date().toISOString() });
  back(path, 'Banner removed.', 'm');
}

/* ---------- Message everyone (bell always; phone alert and email optional) ---------- */
export async function broadcast(mode: 'test' | 'all', form: FormData) {
  const path = '/admin?tab=tools#broadcast';
  const me = await requireAdmin(path);
  const title = text(form.get('title'), 120), body = text(form.get('body'), 600), link = linkOk(text(form.get('link'), 300)) || '/';
  const push = form.get('push') === 'on', email = form.get('email') === 'on';
  if (title.length < 2) back(path, 'Add a title.');
  if (mode === 'all' && String(form.get('confirm') ?? '').trim().toUpperCase() !== 'SEND') back(path, 'Type SEND in the box to message everyone.');
  const svc = admin();
  let ids: string[] = [me.id];
  if (mode === 'all') {
    ids = [];
    for (let from = 0; from < 50000; from += 1000) {
      const { data } = await svc.from('profiles').select('id').eq('banned', false).range(from, from + 999);
      if (!data?.length) break;
      ids.push(...data.map((p: { id: string }) => p.id));
      if (data.length < 1000) break;
    }
  }
  // News category: the bell skips people who switched News off; phone and email follow their choices.
  await insertNotices(ids.map((user_id) => ({ user_id, title: title.slice(0, 160), body: body.slice(0, 400), link: link.startsWith('/') ? link : '/', category: mode === 'test' ? 'admin' : 'news', emailed: true })));
  if (push) await pushTo(mode === 'test' ? ids : await wanting(ids, 'news', 'p'), { title, body, link });
  let mailed = 0;
  if (email && process.env.RESEND_API_KEY && process.env.EMAIL_FROM) {
    // Email only people who have News set to Email in Settings → Notifications.
    const url = link.startsWith('/') ? `${env.siteUrl}${link}` : link;
    for (const uid of (mode === 'test' ? ids : await wanting(ids, 'news', 'e')).slice(0, 2000)) {
      const { data: u } = await svc.auth.admin.getUserById(uid);
      const to = u?.user?.email;
      if (!to) continue;
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject: title, headers: unsubHeaders(uid, 'news'), text: `${body}\n\n${url}\n\nUnsubscribe from news emails: ${unsubUrl(uid, 'news')}`,
          html: emailHtml({ site: env.siteUrl, kicker: 'News from MerchBabes', title, body, cta: 'Take a look', url, footer: 'You get news emails because News is set to Email in your settings.', footerLink: { text: 'Choose what you get', url: `${env.siteUrl}/me/settings#notifications` }, unsub: unsubUrl(uid, 'news') }) }),
      });
      if (res.ok) mailed++;
    }
  }
  if (mode === 'all') await svc.from('broadcasts').insert({ sent_by: me.id, title, body, link, push, email, recipients: ids.length });
  back(path, mode === 'test' ? `Test sent to you${push ? ' (bell + phone)' : ' (bell)'}${email ? `, ${mailed ? 'and emailed' : 'email skipped (your morning email is off or email isn’t set up)'}` : ''}.` : `Sent to ${ids.length} accounts${email ? `, ${mailed} emailed` : ''}.`, 'm');
}

/* ---------- One person ---------- */
export async function messagePerson(userId: string, returnTo: string, form: FormData) {
  const path = safe(returnTo, '/admin?tab=people');
  await requireAdmin(path);
  const body = text(form.get('body'), 400);
  if (body.length < 2) back(path, 'Write a message first.');
  const svc = admin();
  await insertNotices([{ user_id: userId, title: 'Message from the MerchBabes admin', body, link: '/notifications', category: 'admin', emailed: true }]);
  await pushTo([userId], { title: 'Message from the MerchBabes admin', body, link: '/notifications' });
  back(path, 'Sent to their bell (and phone, if alerts are on).', 'm');
}

/* ---------- Deals: nudge both people on a stalled deal ---------- */
export async function nudgeDeal(orderId: string, returnTo: string) {
  const path = safe(returnTo, '/admin?tab=deals');
  await requireAdmin(path);
  const svc = admin();
  const { data: o } = await svc.from('orders').select('id,title,buyer_id,seller_id,status').eq('id', orderId).maybeSingle();
  if (!o) back(path, 'Deal not found.');
  const n = (who: 'fan' | 'hero') => ({ title: `Still on? ${o.title}`, body: o.status === 'handed_off'
    ? (who === 'fan' ? 'Your hero marked this handed over. If you have it, confirm so you both get reputation. If not, tell them in the thread.' : 'Waiting on the fan to confirm. Send them a quick message in the thread.')
    : 'This deal hasn’t moved in a while. Check the thread and either finish the hand-off or call it off so nobody’s left waiting.', link: `/orders/${o.id}` });
  await insertNotices([{ user_id: o.buyer_id, ...n('fan'), category: 'deals', emailed: true }, { user_id: o.seller_id, ...n('hero'), category: 'deals', emailed: true }]);
  await pushTo([o.buyer_id], n('fan')); await pushTo([o.seller_id], n('hero'));
  await svc.from('admin_handled').upsert({ key: `deal:${o.id}`, handled_at: new Date().toISOString() });
  back(path, 'Both people got a reminder.', 'm');
}

/* ---------- Mark an attention item handled (or bring it back) ---------- */
export async function setHandled(key: string, handled: boolean, returnTo: string) {
  const path = safe(returnTo, '/admin');
  await requireAdmin(path);
  const k = String(key).slice(0, 200), svc = admin();
  const { error } = handled ? await svc.from('admin_handled').upsert({ key: k, handled_at: new Date().toISOString() }) : await svc.from('admin_handled').delete().eq('key', k);
  if (error) back(path, /admin_handled/.test(error.message) ? 'Handled marks turn on after SQL 0015.' : 'That didn’t save.');
  back(path, handled ? 'Marked handled.' : 'Moved back to the list.', 'm');
}
