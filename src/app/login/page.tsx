import { redirect } from 'next/navigation';
import { safePath } from '@/lib/path';
import { currentUser } from '@/lib/supabase/server';
import { signInWithEmail } from '@/app/actions/auth';
import { GoogleSignIn } from '@/components/GoogleSignIn';
import { Banner } from '@/components/ui';
import Script from 'next/script';
import { SubmitButton } from '@/components/SubmitButton';
import { isReason, signInReason } from '@/lib/signInReason';

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const raw = typeof sp.next === 'string' ? sp.next : '/';
  const next = safePath(raw);
  const why = isReason(sp.why) ? sp.why : undefined;
  const reason = signInReason(next, why);
  if (await currentUser()) redirect(next);
  // hCaptcha (Supabase → Attack Protection). The widget adds an h-captcha-response field to the form it sits in.
  // It stays out of sight until someone types an email (CSS in .auth), so the page opens with just two choices.
  const captchaKey = process.env.NEXT_PUBLIC_HCAPTCHA_SITE_KEY;
  return (
    <div className="wrap page auth">
      <div style={{ display: 'grid', gap: 6 }}>
        <h1 style={{ margin: 0 }}>{reason.title}</h1>
        <p className="dim" style={{ margin: 0 }}>{reason.line ? `${reason.line} ` : ''}New here? Signing in creates your account.</p>
      </div>
      <Banner sp={sp} />
      {/* GOOGLE_CLIENT_ID: the Web client ID from Google Cloud (public; it's in the page). Unset → the old redirect button. */}
      <GoogleSignIn clientId={process.env.GOOGLE_CLIENT_ID || undefined} next={next} />
      <div className="or" aria-hidden="true">or</div>
      <form action={signInWithEmail} className="auth-email">
        <input type="hidden" name="next" value={next} />
        {why && <input type="hidden" name="why" value={why} />}
        <label className="f"><span>Email me a sign-in link</span><input className="inp" id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" /></label>
        {captchaKey && <div className="h-captcha" data-sitekey={captchaKey} data-theme="dark" />}
        <SubmitButton pendingText="Sending…" className="btn wide">Email me a link</SubmitButton>
      </form>
      {captchaKey && <Script src="https://js.hcaptcha.com/1/api.js" strategy="afterInteractive" />}
      <p className="faint" style={{ margin: 0, fontSize: 13 }}>By continuing you agree to the <a href="/terms">Terms</a>, <a href="/rules">House rules</a> and <a href="/privacy">Privacy policy</a>, and confirm you’re 18 or older.</p>
    </div>
  );
}
