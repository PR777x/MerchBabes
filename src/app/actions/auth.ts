'use server';
import { redirect } from 'next/navigation';
import { db } from '@/lib/supabase/server';
import { env } from '@/lib/env';
import { landingPath } from '@/lib/landing';
import { back } from './util';

const safeNext = (v: FormDataEntryValue | null) => { const s = String(v ?? '/'); return s.startsWith('/') && !s.startsWith('//') ? s : '/'; };

export async function signInWithEmail(form: FormData) {
  const email = String(form.get('email') ?? '').trim();
  const next = safeNext(form.get('next'));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) back(`/login?next=${encodeURIComponent(next)}`, 'Enter a valid email address.');
  const s = await db();
  const captchaToken = String(form.get('h-captcha-response') ?? '') || undefined;
  if (process.env.NEXT_PUBLIC_HCAPTCHA_SITE_KEY && !captchaToken) back(`/login?next=${encodeURIComponent(next)}`, 'Tick the “I am human” box, then tap Email me a link.');
  const { error } = await s.auth.signInWithOtp({ email, options: { emailRedirectTo: `${env.siteUrl}/auth/callback?next=${encodeURIComponent(next)}`, captchaToken } });
  if (error) {
    console.error('email sign-in failed', error.status, error.code, error.message);
    if (error.code === 'captcha_failed') back(`/login?next=${encodeURIComponent(next)}`, 'The human check expired or failed. Tick it again, then tap Email me a link.');
    const limited = error.status === 429 || /rate limit|security purposes/i.test(error.message);
    back(`/login?next=${encodeURIComponent(next)}`, limited
      ? 'Too many sign-in emails just now. Wait a minute and try again, or continue with Google.'
      : 'We couldn’t send the email. Try again in a minute, or continue with Google.');
  }
  back(`/login?next=${encodeURIComponent(next)}`, `Check ${email} for a sign-in link.`, 'm');
}

export async function signInWithProvider(form: FormData) {
  const provider = String(form.get('provider'));
  // Apple sign-in needs a paid Apple Developer account; add 'apple' here and a button on /login once it's set up.
  if (provider !== 'google') back('/login', 'Unknown sign-in method.');
  const next = safeNext(form.get('next'));
  const s = await db();
  const { data, error } = await s.auth.signInWithOAuth({ provider, options: { redirectTo: `${env.siteUrl}/auth/callback?next=${encodeURIComponent(next)}` } });
  if (error || !data.url) back('/login', 'Google sign-in isn’t available right now. Use the email link instead.');
  redirect(data.url);
}

/**
 * Google's own "Sign in with Google" button (runs on merchbabes.com, so Google's screen names this site, not the Supabase address).
 * The button hands back an ID token; Supabase checks it against the Google client ID and the nonce we made for this page.
 */
export async function signInWithGoogleToken(token: string, nonce: string, nextRaw: string): Promise<{ to: string } | { error: string }> {
  const failed = 'Google sign-in didn’t work. Try again, or use the email link below.';
  if (typeof token !== 'string' || !token || token.length > 8192 || typeof nonce !== 'string' || !nonce || nonce.length > 200) return { error: failed };
  const next = safeNext(typeof nextRaw === 'string' ? nextRaw : '/');
  const s = await db();
  const { error } = await s.auth.signInWithIdToken({ provider: 'google', token, nonce });
  if (error) {
    console.error('google button sign-in failed', error.status, error.code, error.message);
    return { error: error.status === 429 ? 'Too many sign-in attempts just now. Wait a minute and try again.' : failed };
  }
  return { to: await landingPath(s, next) };
}

export async function signOut() {
  const s = await db();
  await s.auth.signOut();
  redirect('/');
}
