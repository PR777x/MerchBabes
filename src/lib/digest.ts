import 'server-only';
import { unsubHeaders, unsubUrl } from '@/lib/unsub';
import { admin } from '@/lib/supabase/admin';
import { env } from '@/lib/env';
import { emailHtml } from '@/lib/emailHtml';
import { DIGEST_CATS, prefFor, type Cat } from '@/lib/prefs';
import { prefsOf } from '@/lib/prefsServer';

/**
 * Morning digest: one email per person listing bell notices that weren't already emailed
 * (band alerts, matches, show reminders…), only the categories each person set to Email in Settings → Notifications.
 * Runs after the daily import.
 */
export async function runDigest() {
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM;
  if (!key || !from) return { sent: 0, skipped: 'email off' };
  const svc = admin();
  const since = new Date(Date.now() - 26 * 3600e3).toISOString();
  type Row = { id: string; user_id: string; title: string; body: string; link: string; created_at: string; category?: string };
  const q = (cols: string) => svc.from('notifications').select(cols).eq('emailed', false).is('read_at', null).gte('created_at', since).order('created_at', { ascending: false }).limit(5000);
  let { data, error } = await q('id,user_id,title,body,link,created_at,category') as unknown as { data: Row[] | null; error: { message: string } | null };
  if (error && /category/.test(error.message)) ({ data, error } = await q('id,user_id,title,body,link,created_at') as unknown as { data: Row[] | null; error: { message: string } | null });
  if (error) return { sent: 0, skipped: error.message };
  const all = data ?? [];
  const prefs = await prefsOf([...new Set(all.map((n) => n.user_id))]);
  const { data: optedOut } = await svc.from('profiles').select('id').eq('email_digest', false).in('id', [...new Set(all.map((n) => n.user_id))].slice(0, 1000));
  const legacyOff = new Set((optedOut ?? []).map((p: { id: string }) => p.id));
  const byUser = new Map<string, Row[]>(), skippedIds: string[] = [];
  for (const n of all) {
    const cat = (n.category ?? 'shows') as Cat;
    const wanted = DIGEST_CATS.includes(cat) && (prefs.has(n.user_id) ? prefFor(prefs.get(n.user_id), cat).e : !legacyOff.has(n.user_id));
    if (wanted) byUser.set(n.user_id, [...(byUser.get(n.user_id) ?? []), n]); else skippedIds.push(n.id);
  }
  // Not wanted by email: mark them so tomorrow's run doesn't look at them again.
  for (let i = 0; i < skippedIds.length; i += 300) await svc.from('notifications').update({ emailed: true }).in('id', skippedIds.slice(i, i + 300));
  const off = new Set<string>();
  let sent = 0;
  for (const [uid, list] of byUser) {
    const ids = list!.map((n) => n.id);
    if (!off.has(uid)) {
      const { data: u } = await svc.auth.admin.getUserById(uid);
      const to = u?.user?.email;
      if (to) {
        const lines = list!.slice(0, 12).map((n) => `• ${n.title}\n  ${n.body ? n.body.slice(0, 160) + '\n  ' : ''}${env.siteUrl}${n.link}`).join('\n\n');
        const more = list!.length > 12 ? `\n\n…and ${list!.length - 12} more: ${env.siteUrl}/notifications` : '';
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, cache: 'no-store',
          body: JSON.stringify({ from, to: [to], subject: `MerchBabes: ${list!.length} new for you`, headers: unsubHeaders(uid, 'digest'),
            text: `Here’s what happened since yesterday.\n\n${lines}${more}\n\nChoose what you get: ${env.siteUrl}/me/settings#notifications\nUnsubscribe from the morning email: ${unsubUrl(uid, 'digest')}`,
            html: emailHtml({ site: env.siteUrl, kicker: 'Your morning lineup', title: `${list!.length} new for you`, body: 'Here’s what happened since yesterday.',
              items: list!.slice(0, 12).map((n) => ({ title: n.title, body: n.body ? n.body.slice(0, 160) : undefined, url: `${env.siteUrl}${n.link}` })),
              cta: list!.length > 12 ? `See all ${list!.length}` : 'Open your bell', url: `${env.siteUrl}/notifications`,
              footer: 'One email a day, only on days something happened.', footerLink: { text: 'Choose what you get', url: `${env.siteUrl}/me/settings#notifications` }, unsub: unsubUrl(uid, 'digest') }) }),
        });
        if (res.ok) sent++; else console.error('digest email failed', res.status);
      }
    }
    await svc.from('notifications').update({ emailed: true }).in('id', ids);
  }
  return { sent };
}
