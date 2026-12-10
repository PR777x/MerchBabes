'use client';
import { useState } from 'react';

/** A read-only value with a Copy button; falls back to selecting the text if the clipboard is blocked. */
export function CopyField({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
      <label className="sr-only" htmlFor="copy-field">{label}</label>
      <input className="inp" id="copy-field" readOnly value={value} onFocus={(e) => e.currentTarget.select()} style={{ fontSize: 13 }} />
      <button className="btn ghost sm" type="button" onClick={async (e) => {
        const input = (e.currentTarget.previousElementSibling as HTMLInputElement | null);
        try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000); } catch { input?.select(); }
      }}>{done ? 'Copied' : 'Copy'}</button>
    </div>
  );
}
