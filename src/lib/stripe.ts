import 'server-only';
import Stripe from 'stripe';
import { env } from '@/lib/env';

let client: Stripe | null = null;
/** API version follows the installed stripe package, so the types always match. */
export function stripe() {
  return (client ??= new Stripe(env.stripeSecret, { appInfo: { name: 'MerchBabes' } }));
}
