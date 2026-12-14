'use client';
import { useEffect, useRef, useState } from 'react';
import { signInWithGoogleToken, signInWithProvider } from '@/app/actions/auth';

/*
 * "Sign in with Google" using Google's own button (Google Identity Services).
 * It runs on merchbabes.com, so Google's sign-in screen names this site rather than the Supabase project address.
 * If Google's script can't load (blocked, offline, no client ID set), it falls back to the old redirect button.
 */

type Gsi = { accounts: { id: {
  initialize(o: Record<string, unknown>): void;
  renderButton(el: HTMLElement, o: Record<string, unknown>): void;
} } };
declare global { interface Window { google?: Gsi } }

const SRC = 'https://accounts.google.com/gsi/client';
const FAILED = 'Google sign-in didn’t work. Try again, or use the email link below.';

/** A fresh random nonce: Google gets its SHA-256 (hex), Supabase gets the raw value and checks they match. */
async function makeNonce(): Promise<[string, string]> {
  const raw = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return [raw, Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')];
}

function loadGsi(): Promise<Gsi> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  return new Promise((resolve, reject) => {
    let el = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
    if (!el) { el = document.createElement('script'); el.src = SRC; el.async = true; document.head.appendChild(el); }
    el.addEventListener('load', () => (window.google?.accounts?.id ? resolve(window.google) : reject(new Error('Google script loaded without its API'))));
    el.addEventListener('error', () => reject(new Error('Google script blocked')));
    setTimeout(() => reject(new Error('Google script timed out')), 8000);
  });
}

export function GoogleSignIn({ clientId, next }: { clientId?: string; next: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'loading' | 'ready' | 'busy' | 'fallback'>(clientId ? 'loading' : 'fallback');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!clientId) return;
    let live = true;
    (async () => {
      try {
        if (!window.crypto?.subtle) throw new Error('No secure crypto here');
        const [[raw, hashed], g] = await Promise.all([makeNonce(), loadGsi()]);
        if (!live || !box.current) return;
        g.accounts.id.initialize({
          client_id: clientId,
          nonce: hashed,
          context: 'signin',
          ux_mode: 'popup',
          itp_support: true,
          callback: async ({ credential }: { credential?: string }) => {
            if (!credential) return;
            setErr(''); setMode('busy');
            try {
              const r = await signInWithGoogleToken(credential, raw, next);
              if ('to' in r) { window.location.assign(r.to); return; } // full load, so every page sees the new sign-in
              setErr(r.error);
            } catch { setErr(FAILED); }
            setMode('ready');
          },
        });
        const width = Math.max(200, Math.min(400, Math.floor(box.current.getBoundingClientRect().width)));
        g.accounts.id.renderButton(box.current, { type: 'standard', theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'left', width });
        setMode('ready');
      } catch (e) {
        console.warn('Google button unavailable, using the redirect button', e);
        if (live) setMode('fallback');
      }
    })();
    return () => { live = false; };
  }, [clientId, next]);

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div ref={box} className="gsi-box" aria-busy={mode === 'loading' || mode === 'busy'}
        style={{ minHeight: 44, display: mode === 'fallback' ? 'none' : 'block', opacity: mode === 'busy' ? 0.5 : 1, pointerEvents: mode === 'busy' ? 'none' : undefined }} />
      {mode === 'busy' && <p className="faint" style={{ margin: 0, fontSize: 13 }} role="status">Signing you in…</p>}
      {err && <div className="banner err" role="alert">{err}</div>}
      {mode === 'fallback' && (
        <form action={signInWithProvider}>
          <input type="hidden" name="next" value={next} />
          <button className="btn ghost wide" name="provider" value="google" type="submit">Continue with Google</button>
        </form>
      )}
    </div>
  );
}
