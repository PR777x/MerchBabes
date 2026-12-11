import { admin } from '@/lib/supabase/admin';
import { currentUser } from '@/lib/supabase/server';
import { group } from '@/lib/traffic';

export const dynamic = 'force-dynamic';

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse/i;
// Noise from browser extensions and network blips, not our code.
const NOISE = /ResizeObserver loop|Script error\.?$|chrome-extension:|moz-extension:|Load failed|NetworkError|Failed to fetch|AbortError|The operation was aborted|Non-Error promise rejection/i;
let windowStart = 0, windowCount = 0;

function browser(ua: string) {
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Other';
  const br = /SamsungBrowser/.test(ua) ? 'Samsung' : /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other';
  return `${br} · ${os}`;
}

/** Records a browser error for Admin → Health. Capped at 60 a minute per server so a loop can't flood the table. */
export async function POST(req: Request) {
  try {
    const ua = req.headers.get('user-agent') || '';
    if (BOT.test(ua)) return new Response(null, { status: 204 });
    const now = Date.now();
    if (now - windowStart > 60_000) { windowStart = now; windowCount = 0; }
    if (++windowCount > 60) return new Response(null, { status: 204 });
    const b = await req.json().catch(() => ({}));
    const msg = String(b.m ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!msg || NOISE.test(msg) || NOISE.test(String(b.s ?? ''))) return new Response(null, { status: 204 });
    const user = await currentUser().catch(() => null);
    await admin().from('app_errors').insert({
      user_id: user?.id ?? null, path: group(String(b.p || '/')), msg, stack: String(b.s ?? '').slice(0, 2000), ua: browser(ua), build: String(b.b ?? '').slice(0, 40),
    });
  } catch { /* logging must never break anything */ }
  return new Response(null, { status: 204 });
}
