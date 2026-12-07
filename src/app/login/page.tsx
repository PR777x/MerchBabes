import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase/server';
import { signInWithEmail, signInWithProvider } from '@/app/actions/auth';
import { Banner } from '@/components/ui';
import Script from 'next/script';
import { SubmitButton } from '@/components/SubmitButton';

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const next = typeof sp.next === 'string' ? sp.next : '/';
  if (await currentUser()) redirect(next.startsWith('/') ? next : '/');
  // hCaptcha (Supabase → Attack Protection). The widget adds an h-captcha-response field to the form it sits in.
  const captchaKey = process.env.NEXT_PUBLIC_HCAPTCHA_SITE_KEY;
  return (
    <div className="wrap page" style={{ maxWidth: 520 }}>
      <h1>Sign in</h1>
      <Banner sp={sp} />
      <form action={signInWithProvider} className="row">
        <input type="hidden" name="next" value={next} />
        <button className="btn ghost" name="provider" value="google" type="submit">Continue with Google</button>
      </form>
      <form action={signInWithEmail} className="panel">
        <input type="hidden" name="next" value={next} />
        <label className="f"><span>Or get a sign-in link by email</span><input className="inp" id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" /></label>
        {captchaKey && <div className="h-captcha" data-sitekey={captchaKey} data-theme="dark" />}
        <SubmitButton pendingText="Sending…">Email me a link</SubmitButton>
      </form>
      {captchaKey && <Script src="https://js.hcaptcha.com/1/api.js" strategy="afterInteractive" />}
      <p className="faint" style={{ margin: 0, fontSize: 13 }}>New here? Signing in creates your account. By continuing you agree to the <a href="/terms">Terms</a>, <a href="/rules">House rules</a> and <a href="/privacy">Privacy policy</a>, and confirm you’re 18 or older.</p>
    </div>
  );
}
