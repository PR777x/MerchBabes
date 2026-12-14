import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase/server';
import { env } from '@/lib/env';
import { landingPath } from '@/lib/landing';

/*
 * Supabase sends people here after Google or an email link.
 * Redirects use the public site URL, never the request's own origin: behind Firebase App Hosting
 * the request arrives on an internal address (0.0.0.0:8080) that browsers can't reach.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const nextRaw = url.searchParams.get('next') ?? '/';
  const next = nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : '/';
  if (code) {
    const s = await db();
    const { error } = await s.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${env.siteUrl}${await landingPath(s, next)}`);
  }
  return NextResponse.redirect(`${env.siteUrl}/login?e=${encodeURIComponent('That sign-in link expired. Request a new one.')}`);
}
