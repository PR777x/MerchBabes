'use client';
import { useEffect, useState } from 'react';
import { removePushSub, savePushSub, testPush } from '@/app/actions/push';

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';
const bytes = (b64: string) => { const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };

type State = 'loading' | 'unsupported' | 'ios-install' | 'blocked' | 'off' | 'on';

/** Turns phone alerts on or off for this device. */
export function PushToggle() {
  const [st, setSt] = useState<State>('loading');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone;
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !KEY) { setSt(ios && !standalone ? 'ios-install' : 'unsupported'); return; }
      if (Notification.permission === 'denied') { setSt('blocked'); return; }
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager.getSubscription();
      setSt(sub ? 'on' : 'off');
    })().catch(() => setSt('unsupported'));
  }, []);

  async function on() {
    setBusy(true); setMsg('');
    try {
      if ((await Notification.requestPermission()) !== 'granted') { setSt('blocked'); return; }
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(KEY) }));
      const r = await savePushSub(JSON.parse(JSON.stringify(sub)));
      if (!r.ok) throw new Error();
      setSt('on'); setMsg('On for this device.');
    } catch { setMsg('Couldn’t turn alerts on. Try again.'); } finally { setBusy(false); }
  }
  async function off() {
    setBusy(true); setMsg('');
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await removePushSub(sub.endpoint); await sub.unsubscribe(); }
      setSt('off'); setMsg('Off for this device.');
    } catch { setMsg('Couldn’t turn alerts off. Try again.'); } finally { setBusy(false); }
  }

  if (st === 'loading') return <p className="faint" style={{ margin: 0 }}>Checking this device…</p>;
  if (st === 'unsupported') return <p className="dim" style={{ margin: 0 }}>This browser can’t show phone alerts. Chrome on Android or a computer works.</p>;
  if (st === 'ios-install') return <p className="dim" style={{ margin: 0 }}>On iPhone: tap Share → <b>Add to Home Screen</b>, open MerchBabes from your home screen, then come back here to turn alerts on.</p>;
  if (st === 'blocked') return <p className="dim" style={{ margin: 0 }}>Alerts are blocked for merchbabes.com in this browser’s settings. Allow notifications for the site, then reload.</p>;
  return (
    <div className="row">
      {st === 'on'
        ? <><span className="st released">On for this device</span><button className="btn ghost sm" type="button" disabled={busy} onClick={() => testPush().then(() => setMsg('Test sent.'))}>Send a test</button><button className="btn ghost sm" type="button" disabled={busy} onClick={off}>Turn off</button></>
        : <button className="btn sm" type="button" disabled={busy} onClick={on}>{busy ? 'Turning on…' : 'Turn on phone alerts'}</button>}
      {msg && <span className="faint" style={{ fontSize: 13 }} role="status">{msg}</span>}
    </div>
  );
}
