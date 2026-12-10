export type Saved = { id: string; user_id: string; artist: string; words: string; size: string; max_cents: number | null; kind: 'drops' | 'wants' | 'both' };
export type Listing = { kind: 'drops' | 'wants'; artist: string; item: string; show_name: string; city: string; sizes: string[]; cents: number | null };

const low = (s: string) => s.trim().toLowerCase();

/** Does a new listing match a saved search? Every word must appear; size and price only narrow when both sides have one. */
export function matches(s: Saved, l: Listing) {
  if (s.kind !== 'both' && s.kind !== l.kind) return false;
  if (s.artist && !low(l.artist).includes(low(s.artist)) && !low(s.artist).includes(low(l.artist))) return false;
  const hay = low([l.artist, l.item, l.show_name, l.city].join(' '));
  const words = low(s.words).split(/\s+/).filter((w) => w.length >= 2);
  if (words.some((w) => !hay.includes(w))) return false;
  const sizes = l.sizes.filter((x) => x && x !== 'None');
  if (s.size && sizes.length && !sizes.some((x) => low(x) === low(s.size))) return false;
  if (s.max_cents && l.kind === 'drops' && l.cents && l.cents > s.max_cents) return false;
  return true;
}

export function describe(s: Pick<Saved, 'artist' | 'words' | 'size' | 'max_cents' | 'kind'>) {
  const bits = [s.artist, s.words && `“${s.words}”`, s.size && `size ${s.size}`, s.max_cents && `under $${Math.round(s.max_cents / 100)}`].filter(Boolean);
  const what = s.kind === 'drops' ? 'drops' : s.kind === 'wants' ? 'wants' : 'drops and wants';
  return `${what}: ${bits.join(', ')}`;
}
