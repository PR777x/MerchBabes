import { admin } from '@/lib/supabase/admin';
import { env } from '@/lib/env';
import { ics, type CalEvent } from '@/lib/cal';

export const dynamic = 'force-dynamic';

/** Private calendar feed: the shows you're going to, with your hand-offs and asks for each. Subscribe once; it refreshes itself. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const raw = (await params).token.replace(/\.ics$/, '');
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(raw)) return new Response('Not found', { status: 404 });
  const svc = admin();
  const { data: row } = await svc.from('cal_tokens').select('user_id').eq('token', raw).maybeSingle();
  if (!row) return new Response('Not found', { status: 404 });
  const uid = row.user_id as string;
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const { data: going } = await svc.from('show_going').select('can_grab,shows(id,name,starts_on,ends_on,doors,venue,city,status)').eq('user_id', uid);
  const shows = ((going ?? []) as any[]).filter((g) => g.shows && g.shows.status === 'listed' && (g.shows.ends_on ?? g.shows.starts_on) >= since);
  const ids = shows.map((g) => g.shows.id);
  const [{ data: myOrders }, { data: asks }] = await Promise.all([
    svc.from('orders').select('id,title,size,want_id,drop_id,buyer_id,seller_id').or(`seller_id.eq.${uid},buyer_id.eq.${uid}`).eq('status', 'awaiting_handoff').limit(100),
    ids.length ? svc.from('hero_requests').select('show_id,item,size').eq('hero_id', uid).eq('status', 'open').in('show_id', ids) : Promise.resolve({ data: [] }),
  ]);
  const wIds = (myOrders ?? []).map((o: any) => o.want_id).filter(Boolean), dIds = (myOrders ?? []).map((o: any) => o.drop_id).filter(Boolean);
  const [{ data: ow }, { data: od }] = await Promise.all([
    wIds.length ? svc.from('wants').select('id,show_id').in('id', wIds) : Promise.resolve({ data: [] }),
    dIds.length ? svc.from('drops').select('id,show_id').in('id', dIds) : Promise.resolve({ data: [] }),
  ]);
  const showOf = new Map<string, string>([...(ow ?? []), ...(od ?? [])].map((x: any) => [x.id, x.show_id]));
  const events: CalEvent[] = shows.map((g) => {
    const e = g.shows, notes: string[] = [];
    if (e.doors) notes.push(`Doors ${e.doors}`);
    for (const o of (myOrders ?? []) as any[]) if (showOf.get(o.want_id ?? o.drop_id) === e.id)
      notes.push(o.seller_id === uid ? `Hand off: ${o.title}${o.size && o.size !== 'None' ? ` (${o.size})` : ''}` : `Picking up: ${o.title}`);
    for (const a of (asks ?? []) as any[]) if (a.show_id === e.id) notes.push(`Asked to grab: ${a.item}${a.size ? ` (${a.size})` : ''}`);
    if (g.can_grab) notes.push('You said you can grab merch at this show.');
    notes.push(`${env.siteUrl}/shows/${e.id}`);
    return { uid: `show-${e.id}`, start: e.starts_on, end: e.ends_on, title: e.name, place: [e.venue, e.city].filter(Boolean).join(', '), url: `${env.siteUrl}/shows/${e.id}`, notes: notes.join('\n') };
  });
  return new Response(ics(events), { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=900', 'Content-Disposition': 'inline; filename="merchbabes.ics"' } });
}
