export const usd = (cents: number | null | undefined) =>
  cents == null ? '—' : '$' + (cents / 100).toFixed(2).replace(/\.00$/, '');

/** "45" or "45.50" -> 4550. Returns null for anything that isn't a positive amount. */
export function toCents(v: FormDataEntryValue | null): number | null {
  const s = String(v ?? '').trim().replace(/^\$/, '');
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return null;
  const c = Math.round(parseFloat(s) * 100);
  return c >= 100 ? c : null;
}

export const text = (v: FormDataEntryValue | null, max: number) => String(v ?? '').trim().slice(0, max);

export function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

const otherYear = (x: Date) => x.getFullYear() !== new Date().getFullYear();

/** "Sat, Dec 12", or "Sat, Jan 9, 2027" when it isn't this year. */
export function fmtDate(d: string | null) {
  if (!d) return '';
  const x = new Date(d + (d.length === 10 ? 'T12:00:00' : ''));
  return x.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(otherYear(x) ? { year: 'numeric' } : {}) });
}

export function fmtWhen(iso: string | null) {
  if (!iso) return '';
  const x = new Date(iso);
  return x.toLocaleString('en-US', { month: 'short', day: 'numeric', ...(otherYear(x) ? { year: 'numeric' } : {}), hour: 'numeric', minute: '2-digit' });
}

/** What a hero sees instead of the fan's address. */
export function maskAddress(a: { street1: string; city: string; state: string; zip: string }) {
  const street = a.street1.trim().replace(/^(\S{1,3})\S*/, '$1***').replace(/\s.*$/, ' ****');
  return `${street}, ${a.city}, ${a.state} ${a.zip.slice(0, 3)}**`;
}

/** Handles the database assigns at sign-up ("fan_" + 12 hex) until the person picks their own. */
export const isDefaultHandle = (h: string | null | undefined) => !!h && /^fan_[0-9a-f]{12}$/.test(h);
