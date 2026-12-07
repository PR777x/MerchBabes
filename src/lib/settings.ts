import 'server-only';
import { db } from '@/lib/supabase/server';

/**
 * Whether MerchBabes handles payment (Stripe, held funds). Stored as app_settings.payments_enabled.
 * Until that setting exists the app keeps its original behavior (payments required).
 * With payments off, deals run in "arrange directly" beta mode.
 */
export async function paymentsOn() {
  const { data } = await (await db()).from('app_settings').select('value').eq('key', 'payments_enabled').maybeSingle();
  return data ? data.value === 1 : true;
}
