import { NextResponse } from 'next/server';
import { db, currentUser } from '@/lib/supabase/server';

/** Only the hero on the order can open its shipping label. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return new Response('Sign in first', { status: 401 });
  const s = await db();
  const { data: o } = await s.from('orders').select('seller_id,label_url').eq('id', id).maybeSingle();
  if (!o || o.seller_id !== user.id || !o.label_url) return new Response('Not found', { status: 404 });
  return NextResponse.redirect(o.label_url);
}
