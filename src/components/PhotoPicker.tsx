'use client';
import { useRef, useState } from 'react';

type Item = { file: File; url: string };
const MAX_SIDE = 1600;

/** Shrinks a phone photo in the browser (most are 3–8 MB) to a ~300–600 KB JPEG before upload. */
async function shrink(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('type');
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  if (!blob) throw new Error('encode');
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}

/** Photo picker with previews, remove and reorder. Submits the resized files under `name`. */
export function PhotoPicker({ name, max, hint }: { name: string; max: number; hint?: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const out = useRef<HTMLInputElement>(null);

  function sync(next: Item[]) {
    setItems(next);
    const dt = new DataTransfer();
    next.forEach((i) => dt.items.add(i.file));
    if (out.current) out.current.files = dt.files;
  }
  async function add(files: FileList | null) {
    if (!files?.length) return;
    setErr(''); setBusy(true);
    const next = [...items];
    for (const f of Array.from(files)) {
      if (next.length >= max) { setErr(`Up to ${max} photo${max === 1 ? '' : 's'}.`); break; }
      try { const small = await shrink(f); next.push({ file: small, url: URL.createObjectURL(small) }); }
      catch { setErr('That photo type isn’t supported. Use JPG, PNG or WebP (on Android, set the camera to save JPEG).'); }
    }
    sync(next); setBusy(false);
  }
  const remove = (i: number) => { URL.revokeObjectURL(items[i].url); sync(items.filter((_, k) => k !== i)); };
  const left = (i: number) => { if (i === 0) return; const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; sync(n); };

  return (
    <div className="picker">
      <input ref={out} type="file" name={name} multiple hidden tabIndex={-1} aria-hidden="true" />
      {!!items.length && <div className="thumbs">{items.map((it, i) => (
        <figure key={it.url}>
          <img src={it.url} alt={`Photo ${i + 1}`} />
          <figcaption className="row">
            {i > 0 && <button type="button" className="btn ghost sm" onClick={() => left(i)} aria-label={`Move photo ${i + 1} earlier`}>←</button>}
            <button type="button" className="btn danger sm" onClick={() => remove(i)} aria-label={`Remove photo ${i + 1}`}>Remove</button>
          </figcaption>
          {i === 0 && max > 1 && <span className="mono cover-tag">Cover</span>}
        </figure>))}</div>}
      {items.length < max && (
        <label className="dropzone">
          <input type="file" accept="image/*" multiple={max > 1} onChange={(e) => { void add(e.target.files); e.target.value = ''; }} disabled={busy} />
          <b>{busy ? 'Preparing…' : items.length ? 'Add another photo' : max > 1 ? `Add up to ${max} photos` : 'Add a photo'}</b>
          <span className="faint">{hint ?? 'Photos are resized on your phone before upload.'}</span>
        </label>
      )}
      {err && <p className="err-text" role="alert">{err}</p>}
    </div>
  );
}
