'use client';
import { useRef, useState } from 'react';

/** Swipeable photo row; tap a photo for full screen with previous/next. */
export function Gallery({ urls, alt }: { urls: string[]; alt: string }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(0);
  if (!urls.length) return null;
  const open = (k: number) => { setI(k); dlg.current?.showModal(); };
  return (
    <>
      <div className={`gallery ${urls.length === 1 ? 'one' : ''}`}>
        {urls.map((u, k) => (
          <button key={u} type="button" className="gal-item" onClick={() => open(k)} aria-label={`View photo ${k + 1} of ${urls.length} full screen`}>
            <img src={u} alt={`${alt}, photo ${k + 1}`} loading={k ? 'lazy' : undefined} />
          </button>))}
      </div>
      <dialog ref={dlg} className="lightbox" onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
        <img src={urls[i]} alt={`${alt}, photo ${i + 1}`} />
        <div className="row lb-bar">
          {urls.length > 1 && <button type="button" className="btn ghost sm" onClick={() => setI((i - 1 + urls.length) % urls.length)}>← Prev</button>}
          <span className="mono dim">{i + 1} / {urls.length}</span>
          {urls.length > 1 && <button type="button" className="btn ghost sm" onClick={() => setI((i + 1) % urls.length)}>Next →</button>}
          <button type="button" className="btn sm" onClick={() => dlg.current?.close()} autoFocus>Close</button>
        </div>
      </dialog>
    </>
  );
}
