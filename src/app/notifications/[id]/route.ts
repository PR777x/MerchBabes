import { NextResponse } from 'next/server';
import { currentUser, db } from '@/lib/supabase/server';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';

/** Opening a notification marks it read, then goes where it points (always a path on this site). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return NextResponse.redirect(`${env.siteUrl}/login?next=/notifications`);
  const s = await db();
  const n = Number(id);
  if (!Number.isSafeInteger(n)) return NextResponse.redirect(`${env.siteUrl}/notifications`);
  const { data } = await s.from('notifications').select('link').eq('id', n).maybeSingle();
  await s.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n).is('read_at', null);
  const link = typeof data?.link === 'string' && data.link.startsWith('/') && !data.link.startsWith('//') ? data.link : '/notifications';
  return NextResponse.redirect(`${env.siteUrl}${link}`);
}
