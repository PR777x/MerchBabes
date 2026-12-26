'use server';
import { requireUser } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { pushTo } from '@/lib/push';

type Sub = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

/** Our server posts to this address, so it can't be an internal one: a normal https host name, no IP address or port. */
function publicHttps(u: string) {
  try { const x = new URL(u); return x.protocol === 'https:' && !x.port && !x.username && /^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(x.hostname) && !/\.(internal|local|localhost)$/i.test(x.hostname); } catch { return false; }
}

/** Called from the phone-alerts switch after the browser hands us its push subscription. */
export async function savePushSub(sub: Sub) {
  const user = await requireUser('/me/settings');
  const endpoint = String(sub?.endpoint ?? ''), p256dh = String(sub?.keys?.p256dh ?? ''), auth = String(sub?.keys?.auth ?? '');
  if (!publicHttps(endpoint) || endpoint.length > 1000 || !p256dh || p256dh.length > 200 || !auth || auth.length > 100) return { ok: false };
  const { error } = await admin().from('push_subs').upsert({ endpoint, user_id: user.id, p256dh, auth });
  return { ok: !error };
}

export async function removePushSub(endpoint: string) {
  const user = await requireUser('/me/settings');
  await admin().from('push_subs').delete().eq('endpoint', String(endpoint).slice(0, 1000)).eq('user_id', user.id);
  return { ok: true };
}

export async function testPush() {
  const user = await requireUser('/me/settings');
  await pushTo([user.id], { title: 'MerchBabes alerts are on', body: 'You’ll get offers, messages and wants at your shows here.', link: '/notifications', tag: 'test' });
  return { ok: true };
}
