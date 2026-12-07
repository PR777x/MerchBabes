'use server';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/supabase/server';
import { admin } from '@/lib/supabase/admin';
import { stripe } from '@/lib/stripe';
import { env } from '@/lib/env';
import { back } from './util';

/** Creates the hero's Stripe Express account if needed, then sends them to Stripe's hosted onboarding. */
export async function startPayouts() {
  const user = await requireUser('/me/settings');
  const svc = admin();
  const { data: p } = await svc.from('profiles').select('stripe_account_id').eq('id', user.id).single();
  let account = p?.stripe_account_id as string | null;
  if (!account) {
    const acct = await stripe().accounts.create({
      type: 'express', country: 'US', email: user.email ?? undefined,
      capabilities: { transfers: { requested: true } },
      metadata: { user_id: user.id },
    }, { idempotencyKey: `acct-${user.id}` });
    account = acct.id;
    await svc.from('profiles').update({ stripe_account_id: account }).eq('id', user.id).is('stripe_account_id', null);
  }
  const link = await stripe().accountLinks.create({
    account, type: 'account_onboarding',
    refresh_url: `${env.siteUrl}/me/settings?payouts=retry`, return_url: `${env.siteUrl}/me/settings?payouts=done`,
  });
  redirect(link.url);
}

export async function openStripeDashboard() {
  const user = await requireUser('/me/settings');
  const { data: p } = await admin().from('profiles').select('stripe_account_id').eq('id', user.id).single();
  if (!p?.stripe_account_id) back('/me/settings#payouts', 'Set up payouts first.');
  const login = await stripe().accounts.createLoginLink(p.stripe_account_id);
  redirect(login.url);
}
