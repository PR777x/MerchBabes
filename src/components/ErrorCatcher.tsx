'use client';
import { useEffect } from 'react';

/** Sends uncaught browser errors to Admin → Health (message, stack, page, build). At most 5 per page load. */
export function ErrorCatcher() {
  useEffect(() => {
    let sent = 0;
    const seen = new Set<string>();
    const report = (m: string, s?: string) => {
      if (!m || sent >= 5 || seen.has(m)) return;
      seen.add(m); sent++;
      const body = JSON.stringify({ m: m.slice(0, 300), s: (s || '').slice(0, 2000), p: location.pathname, b: process.env.NEXT_PUBLIC_BUILD || '' });
      try { navigator.sendBeacon?.('/api/err', new Blob([body], { type: 'application/json' })) || fetch('/api/err', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }); } catch { /* ignore */ }
    };
    const onErr = (e: ErrorEvent) => report(e.message || String(e.error), e.error?.stack);
    const onRej = (e: PromiseRejectionEvent) => { const r = e.reason; report(r?.message || String(r), r?.stack); };
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onRej);
    return () => { window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onRej); };
  }, []);
  return null;
}
