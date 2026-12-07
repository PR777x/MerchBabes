'use client';
import { useState } from 'react';

/** Opens the phone's share sheet when available, otherwise copies the link. */
export function ShareButton({ url, title }: { url: string; title: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'show'>('idle');
  async function go() {
    try {
      if (typeof navigator.share === 'function') { await navigator.share({ title, url }); return; }
      await navigator.clipboard.writeText(url); setState('copied'); setTimeout(() => setState('idle'), 2500);
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setState('show');
    }
  }
  return (
    <span className="row" style={{ gap: 6 }}>
      <button type="button" className="btn ghost sm" onClick={go}>{state === 'copied' ? 'Link copied' : 'Share'}</button>
      {state === 'show' && <input className="inp" readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Link to copy" style={{ width: 240 }} autoFocus />}
    </span>
  );
}
