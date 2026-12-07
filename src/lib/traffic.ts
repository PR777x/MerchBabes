/** "/wants/8f2c…" → "/wants/:id", so the counter groups pages instead of storing every URL. */
export function group(path: string) {
  const p = (path || '/').split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  const seg = p.split('/').filter(Boolean);
  if (!seg.length) return '/';
  const top = seg[0].toLowerCase();
  if (!/^[a-z-]{1,20}$/.test(top)) return 'other';
  if (seg.length === 1) return `/${top}`;
  const named: Record<string, string> = { u: '/u/:handle', bands: '/bands/:band', shop: '/shop/:band' };
  if (named[top]) return named[top];
  const rest = seg.slice(1).map((s) => (/^[a-z]{1,12}$/.test(s) ? s : ':id')).slice(0, 3);
  return `/${top}/${rest.join('/')}`.slice(0, 40);
}

