import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

/** Service-role client. Bypasses row-level security, so use it only after checking who is asking. */
export function admin() {
  return createClient(env.supabaseUrl, env.supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Suspended accounts are read-only. Server code that writes with full access (bypassing the database's own check) asks this first. */
export async function isSuspended(userId: string | null | undefined) {
  if (!userId) return false;
  const { data } = await admin().from('profiles').select('banned').eq('id', userId).maybeSingle();
  return !!data?.banned;
}

export async function isAdmin(userId: string) {
  const { data } = await admin().from('profiles').select('is_admin').eq('id', userId).maybeSingle();
  return !!data?.is_admin;
}
