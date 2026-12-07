'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

type Props = {
  name: string;            // file input name the server action reads
  outW: number;            // output width in px
  aspect: number;          // width / height
  round?: boolean;         // circular mask in the preview (avatars)
  current?: string | null; // existing image to show before a new one is picked
  label: string;
  removeName?: string;     // checkbox name to clear the current image
};

/**
 * Pick a photo, then drag to position and zoom to frame it. The framed result is rendered in the
 * browser to a small JPEG and placed in a hidden file input, so the server only ever gets the crop.
 */
export function ImageCropper({ name, outW, aspect, round, current, label, removeName }: Props) {
  const W = outW, H = Math.round(outW / aspect);
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [err, setErr] = useState('');
  const [removed, setRemoved] = useState(false);
  const view = useRef<HTMLCanvasElement>(null);
  const out = useRef<HTMLInputElement>(null);
  const drag = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);

  const geom = useCallback((z: number, o: { x: number; y: number }) => {
    if (!img) return null;
    const s = Math.max(W / img.width, H / img.height) * z;
    const iw = img.width * s, ih = img.height * s;
    const mx = (iw - W) / 2, my = (ih - H) / 2;
    const x = Math.max(-mx, Math.min(mx, o.x)), y = Math.max(-my, Math.min(my, o.y));
    return { s, iw, ih, x, y };
  }, [img, W, H]);

  const paint = useCallback((ctx: CanvasRenderingContext2D) => {
    const g = geom(zoom, off);
    if (!img || !g) return;
    ctx.fillStyle = '#0c0c0c'; ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (W - g.iw) / 2 + g.x, (H - g.ih) / 2 + g.y, g.iw, g.ih);
  }, [geom, img, zoom, off, W, H]);

  // Redraw the preview on every change; write the file shortly after the last change.
  useEffect(() => {
    if (!img || !view.current) return;
    paint(view.current.getContext('2d')!);
    const t = setTimeout(() => {
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      paint(c.getContext('2d')!);
      c.toBlob((b) => {
        if (!b || !out.current) return;
        const dt = new DataTransfer();
        dt.items.add(new File([b], `${name}.jpg`, { type: 'image/jpeg' }));
        out.current.files = dt.files;
      }, 'image/jpeg', 0.88);
    }, 250);
    return () => clearTimeout(t);
  }, [img, zoom, off, paint, W, H, name]);

  async function pick(f: File | undefined) {
    if (!f) return;
    setErr('');
    try {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) throw new Error();
      const bmp = await createImageBitmap(f);
      setImg(bmp); setZoom(1); setOff({ x: 0, y: 0 }); setRemoved(false);
    } catch { setErr('That photo type isn’t supported. Use JPG, PNG or WebP.'); }
  }

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!img) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, ox: off.x, oy: off.y };
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drag.current) return;
    const k = W / e.currentTarget.getBoundingClientRect().width;
    const g = geom(zoom, { x: drag.current.ox + (e.clientX - drag.current.px) * k, y: drag.current.oy + (e.clientY - drag.current.py) * k });
    if (g) setOff({ x: g.x, y: g.y });
  }
  function zoomTo(z: number) { setZoom(z); const g = geom(z, off); if (g) setOff({ x: g.x, y: g.y }); }
  function reset() { setImg(null); if (out.current) out.current.value = ''; }

  const showCurrent = !img && current && !removed;
  return (
    <div className="cropper">
      <span className="mono dim" style={{ fontSize: 11 }}>{label}</span>
      <div className={`crop-frame${round ? ' round' : ''}`} style={{ aspectRatio: `${W} / ${H}` }}>
        {img ? <canvas ref={view} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
                 aria-label="Drag to position the photo" role="img" />
          : showCurrent ? <img src={current!} alt="" referrerPolicy="no-referrer" /> : <span className="faint mono" style={{ fontSize: 11 }}>No photo</span>}
      </div>
      {img && <label className="f zoom"><span>Zoom</span><input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => zoomTo(+e.target.value)} /></label>}
      {img && <p className="faint" style={{ margin: 0, fontSize: 13 }}>Drag the photo to position it. It saves when you tap Save below.</p>}
      <div className="row">
        <label className="btn ghost sm" style={{ position: 'relative', overflow: 'hidden' }}>
          {img || current ? 'Choose a different photo' : 'Choose a photo'}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => pick(e.target.files?.[0])} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} />
        </label>
        {img && <button type="button" className="btn ghost sm" onClick={reset}>Undo</button>}
        {!img && current && removeName && <label className="row" style={{ gap: 6, fontSize: 14 }}><input type="checkbox" name={removeName} checked={removed} onChange={(e) => setRemoved(e.target.checked)} /> Remove current photo</label>}
      </div>
      {err && <p className="err-text" role="alert">{err}</p>}
      <input ref={out} type="file" name={name} hidden tabIndex={-1} aria-hidden="true" />
    </div>
  );
}
