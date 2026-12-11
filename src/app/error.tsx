'use client';
import { useEffect } from 'react';
import Link from 'next/link';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Page crashes land in Admin → Health too (server errors carry only a digest id; the details are in the server logs).
  useEffect(() => {
    const body = JSON.stringify({ m: `Page crashed: ${error.message || 'unknown'}${error.digest ? ` (digest ${error.digest})` : ''}`, s: error.stack || '', p: location.pathname, b: process.env.NEXT_PUBLIC_BUILD || '' });
    try { fetch('/api/err', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'application/json' } }); } catch { /* ignore */ }
  }, [error]);
  return (
    <div className="wrap page" style={{ maxWidth: 640 }}>
      <span className="mono" style={{ color: 'var(--rose)' }}>Feedback squeal</span>
      <h1>Something broke</h1>
      <p className="dim" style={{ margin: 0 }}>Try again. If it keeps happening, report it to the board admin with what you were doing.</p>
      <div className="row"><button className="btn" onClick={reset}>Try again</button><Link className="btn ghost" href="/">Back to the board</Link></div>
    </div>
  );
}
