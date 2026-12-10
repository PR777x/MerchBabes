import 'server-only';
import { admin } from '@/lib/supabase/admin';
import { env } from '@/lib/env';
import { emailHtml } from '@/lib/emailHtml';

/**
 * Morning digest: one email per person listing bell notices that weren't already emailed
 * (band alerts, matches, show reminders), for people who leave the digest on. Runs after the daily import.
 */
export async function runDigest() {
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM;
  if (!key || !from) return { sent: 0, skipped: 'email off' };
  const svc = admin();
  const since = new Date(Date.now() - 26 * 3600e3).toISOString();
  const { data, error } = await svc.from('notifications').select('id,user_id,title,body,link,created_at')
    .eq('emailed', false).is('read_at', null).gte('created_at', since).order('created_at', { ascending: false }).limit(5000);
  if (error) return { sent: 0, skipped: error.message };
  const byUser = new Map<string, typeof data>();
  for (const n of data ?? []) byUser.set(n.user_id, [...(byUser.get(n.user_id) ?? []), n]);
  const { data: optedOut } = await svc.from('profiles').select('id').eq('email_digest', false).in('id', [...byUser.keys()].slice(0, 1000));
  const off = new Set((optedOut ?? []).map((p: { id: string }) => p.id));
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
          body: JSON.stringify({ from, to: [to], subject: `MerchBabes: ${list!.length} new for you`,
            text: `Here’s what happened since yesterday.\n\n${lines}${more}\n\nTurn this daily email off: ${env.siteUrl}/me/settings#email`,
            html: emailHtml({ site: env.siteUrl, kicker: 'Your morning lineup', title: `${list!.length} new for you`, body: 'Here’s what happened since yesterday.',
              items: list!.slice(0, 12).map((n) => ({ title: n.title, body: n.body ? n.body.slice(0, 160) : undefined, url: `${env.siteUrl}${n.link}` })),
              cta: list!.length > 12 ? `See all ${list!.length}` : 'Open your bell', url: `${env.siteUrl}/notifications`,
              footer: 'One email a day, only on days something happened.', footerLink: { text: 'Turn it off', url: `${env.siteUrl}/me/settings#email` } }) }),
        });
        if (res.ok) sent++; else console.error('digest email failed', res.status);
      }
    }
    await svc.from('notifications').update({ emailed: true }).in('id', ids);
  }
  return { sent };
}
