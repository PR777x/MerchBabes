'use server';
import { db, requireUser } from '@/lib/supabase/server';
import { text, toCents } from '@/lib/format';
import { SIZES } from '@/components/ui';
import { describe } from '@/lib/searches';
import { back, friendly } from './util';

const safe = (p: unknown, fallback: string) => (typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') ? p : fallback);

/** Save a search: get a bell, phone and morning-email alert when a matching drop or want goes up. */
export async function saveSearch(form: FormData) {
  const path = safe(form.get('back'), '/me/settings#searches');
  const user = await requireUser(path);
  const artist = text(form.get('artist'), 80), words = text(form.get('words'), 80);
  const size = SIZES.includes(String(form.get('size'))) && form.get('size') !== 'None' ? String(form.get('size')) : '';
  const maxRaw = String(form.get('max') ?? '').trim(), max = maxRaw ? toCents(maxRaw) : null;
  const kind = ['drops', 'wants', 'both'].includes(String(form.get('kind'))) ? String(form.get('kind')) : 'drops';
  if (!artist && !words) back(path, 'Add a band or some words to look for.');
  if (maxRaw && !max) back(path, 'Enter the max price as a dollar amount, like 60.');
  const { error } = await (await db()).from('saved_searches').insert({ user_id: user.id, artist, words, size, max_cents: max, kind });
  if (error) back(path, /saved_searches/.test(error.message) && !/row-level/.test(error.message) ? 'Saved searches turn on after the latest database update.' : /row-level/.test(error.message) ? 'You can keep up to 20 saved searches. Remove one in Settings first.' : friendly(error));
  back(path, `Saved. We’ll alert you about new ${describe({ artist, words, size, max_cents: max, kind: kind as 'drops' })}.`, 'm');
}

export async function removeSearch(id: string) {
  const path = '/me/settings#searches';
  await requireUser(path);
  await (await db()).from('saved_searches').delete().eq('id', id);
  back(path, 'Saved search removed.', 'm');
}
