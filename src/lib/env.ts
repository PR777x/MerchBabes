import 'server-only';

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}

// Getters, so a missing key fails the request that needs it rather than the whole build.
export const env = {
  get siteUrl() { return (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, ''); },
  get supabaseUrl() { return need('NEXT_PUBLIC_SUPABASE_URL'); },
  get supabaseAnonKey() { return need('NEXT_PUBLIC_SUPABASE_ANON_KEY'); },
  get supabaseServiceKey() { return need('SUPABASE_SERVICE_ROLE_KEY'); },
  get stripeSecret() { return need('STRIPE_SECRET_KEY'); },
  get stripeWebhookSecrets() {
    return [process.env.STRIPE_WEBHOOK_SECRET, process.env.STRIPE_CONNECT_WEBHOOK_SECRET].filter((x): x is string => !!x);
  },
  get shippoToken() { return need('SHIPPO_API_TOKEN'); },
  get shippoWebhookToken() { return need('SHIPPO_WEBHOOK_TOKEN'); },
  get cronSecret() { return need('CRON_SECRET'); },
};
