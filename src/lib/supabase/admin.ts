import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

/** Service-role client. Bypasses row-level security, so use it only after checking who is asking. */
export function admin() {
  return createClient(env.supabaseUrl, env.supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function isAdmin(userId: string) {
  const { data } = await admin().from('profiles').select('is_admin').eq('id', userId).maybeSingle();
  return !!data?.is_admin;
}
