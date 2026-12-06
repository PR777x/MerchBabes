import 'server-only';
import { admin } from '@/lib/supabase/admin';
import { stripe } from '@/lib/stripe';

/* Kept out of the 'use server' actions file so it can't be called from the browser. */
/** Re-reads the account right after onboarding instead of waiting for the webhook. */
export async function refreshPayoutStatus(userId: string) {
  const svc = admin();
  const { data: p } = await svc.from('profiles').select('stripe_account_id').eq('id', userId).single();
  if (!p?.stripe_account_id) return false;
  const acct = await stripe().accounts.retrieve(p.stripe_account_id);
  const ready = acct.capabilities?.transfers === 'active' && !!acct.details_submitted && !!acct.payouts_enabled;
  await svc.from('profiles').update({ payouts_ready: ready }).eq('id', userId);
  return ready;
}

