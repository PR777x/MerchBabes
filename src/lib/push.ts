import 'server-only';
import webpush from 'web-push';
import { admin } from '@/lib/supabase/admin';

/** Phone alerts through the browser's own push service. Off until both VAPID keys are set. */
const PUB = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '', PRIV = process.env.VAPID_PRIVATE_KEY ?? '';
export const pushReady = () => PUB.length > 40 && PRIV.length > 20;
let configured = false;

type Msg = { title: string; body: string; link: string; tag?: string };

/** Sends to every device these people turned alerts on for. Dead devices are forgotten. Never throws. */
export async function pushTo(userIds: string[], m: Msg) {
  if (!pushReady() || !userIds.length) return;
  try {
    if (!configured) { webpush.setVapidDetails('mailto:support@merchbabes.com', PUB, PRIV); configured = true; }
    const svc = admin();
    const { data: subs } = await svc.from('push_subs').select('endpoint,p256dh,auth').in('user_id', [...new Set(userIds)].slice(0, 500));
    const payload = JSON.stringify({ title: m.title.slice(0, 120), body: m.body.slice(0, 240), link: m.link.startsWith('/') ? m.link : '/notifications', tag: m.tag });
    await Promise.all((subs ?? []).map(async (s: { endpoint: string; p256dh: string; auth: string }) => {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600, urgency: 'normal' }); }
      catch (e) { const code = (e as { statusCode?: number }).statusCode; if (code === 404 || code === 410) await svc.from('push_subs').delete().eq('endpoint', s.endpoint); }
    }));
  } catch (e) { console.error('push failed', e); }
}
