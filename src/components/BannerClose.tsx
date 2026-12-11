'use client';
import { useEffect, useState } from 'react';

/** Wraps the site banner: hides it once this browser closed this version of the message. */
export function BannerClose({ id, children }: { id: string; children: React.ReactNode }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => { try { if (localStorage.getItem('mb-banner') === id) setHidden(true); } catch { /* private mode */ } }, [id]);
  if (hidden) return null;
  return <div onClick={(e) => { if ((e.target as HTMLElement).closest('[data-close]')) { setHidden(true); try { localStorage.setItem('mb-banner', id); } catch { /* ignore */ } } }}>{children}</div>;
}
