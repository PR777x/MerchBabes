import 'server-only';
import { redirect } from 'next/navigation';

/** Sends the user back to `path` with a message the page shows in a banner. */
export function back(path: string, message: string, kind: 'e' | 'm' = 'e'): never {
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
