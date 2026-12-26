import 'server-only';
import { safePath } from '@/lib/path';
import { redirect } from 'next/navigation';

/** Sends the user back to `path` with a message the page shows in a banner. */
export function back(to: string, message: string, kind: 'e' | 'm' = 'e'): never {
  const path = safePath(to);
  const sep = path.includes('?') ? '&' : '?';
  redirect(`${path}${sep}${kind}=${encodeURIComponent(message)}`);
}

/** Turns a Postgres/Supabase error into something a person can act on. */
export function friendly(err: { message?: string; code?: string } | null | undefined, fallback = 'That didn’t save. Try again.') {
  if (!err) return fallback;
  if (/row-level security|permission denied/.test(err.message ?? '')) return 'You don’t have permission to do that.';
  if (err.code === 'P0001' || err.code === 'P0002' || err.code === '42501') return err.message ?? fallback; // raised by our functions
  if (err.code === '23505') return 'You already did that.';
  if (err.code === '23514') return 'Something in the form is too long or out of range.';
  return fallback;
}

/** True when the user already created `max` rows in `table` within the window. Blocks spam floods. */
export async function overLimit(s: { from: (t: string) => any }, table: string, col: string, userId: string, max: number, minutes = 60) {
  const since = new Date(Date.now() - minutes * 60000).toISOString();
  const { count } = await s.from(table).select('id', { count: 'exact', head: true }).eq(col, userId).gte('created_at', since);
  return (count ?? 0) >= max;
}

/**
 * Deals are for adults. Anyone who hasn't ticked "I'm 18 or older" is sent to confirm before posting, offering or claiming.
 * Before SQL 0018 runs there's nothing to check, so nobody is stopped.
 */
export async function requireAdult(s: { rpc: (fn: string, args: Record<string, unknown>) => any }, next: string) {
  const { data, error } = await s.rpc('adult_confirmed', {});
  if (!error && data === false) redirect(`/welcome?adult=1&next=${encodeURIComponent(next)}`);
}
