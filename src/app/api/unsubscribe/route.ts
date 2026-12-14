import { admin } from '@/lib/supabase/admin';
import { env } from '@/lib/env';
import { catsFor, scopeLabel, validUnsub, type Scope } from '@/lib/unsub';
import type { Prefs } from '@/lib/prefs';

export const dynamic = 'force-dynamic';

/** Turns email off for one kind of notice, keeping the bell and phone choices as they were. */
async function apply(userId: string, scope: Scope) {
  const svc = admin();
  const { data } = await svc.from('notify_prefs').select('prefs').eq('user_id', userId).maybeSingle();
  const prefs: Prefs = { ...((data?.prefs as Prefs | undefined) ?? {}) };
  for (const c of catsFor(scope)) prefs[c] = { ...(prefs[c] ?? {}), e: false };
  const { error } = await svc.from('notify_prefs').upsert({ user_id: userId, prefs, updated_at: new Date().toISOString() });
  if (scope === 'digest') await svc.from('profiles').update({ email_digest: false }).eq('id', userId);
  return !error;
}

const page = (title: string, body: string, form = '') => new Response(
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · MerchBabes</title>
<style>body{margin:0;background:#0c0c0c;color:#f4f1ea;font:16px/1.5 system-ui,sans-serif}main{max-width:520px;margin:12vh auto;padding:0 20px}h1{font-size:28px;margin:0 0 8px}p{color:#b9b3a8}button,a.b{display:inline-block;background:#f27d26;color:#0c0c0c;border:0;padding:12px 18px;font-weight:700;font-size:16px;cursor:pointer;text-decoration:none}a{color:#f27d26}</style></head>
<body><main><h1>${title}</h1><p>${body}</p>${form}</main></body></html>`,
  { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
);

const params = (url: URL) => ({ u: url.searchParams.get('u') ?? '', s: url.searchParams.get('s') ?? '', t: url.searchParams.get('t') ?? '' });
const bad = () => page('That link didn’t work', `It may be cut off. You can change every email choice in <a href="${env.siteUrl}/me/settings#notifications">Settings</a>.`);

/** Opening the link shows a button rather than unsubscribing, because mail scanners open links on their own. */
export async function GET(req: Request) {
  const url = new URL(req.url), { u, s, t } = params(url);
  if (!validUnsub(u, s, t)) return bad();
  const q = `u=${encodeURIComponent(u)}&s=${encodeURIComponent(s)}&t=${encodeURIComponent(t)}`;
  return page('Unsubscribe?', `Stop ${scopeLabel(s as Scope)} from MerchBabes. Your bell and phone alerts stay as they are.`,
    `<form method="post" action="/api/unsubscribe?${q}"><button type="submit">Unsubscribe</button></form><p style="margin-top:20px"><a href="${env.siteUrl}/me/settings#notifications">Choose exactly what you get instead</a></p>`);
}

/** Mail apps' one-click unsubscribe (RFC 8058) and the button above both land here. */
export async function POST(req: Request) {
  const url = new URL(req.url), { u, s, t } = params(url);
  if (!validUnsub(u, s, t)) return new Response('Invalid link', { status: 400 });
  const ok = await apply(u, s as Scope);
  if (!ok) return page('That didn’t save', `Try again in a minute, or change it in <a href="${env.siteUrl}/me/settings#notifications">Settings</a>.`);
  return page('You’re unsubscribed', `No more ${scopeLabel(s as Scope)}. You can turn them back on any time in <a href="${env.siteUrl}/me/settings#notifications">Settings</a>.`);
}
