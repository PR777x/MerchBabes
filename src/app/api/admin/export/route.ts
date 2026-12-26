import { currentUser } from '@/lib/supabase/server';
import { admin, isAdmin } from '@/lib/supabase/admin';
import { every, loadDeals, loadPeople } from '@/lib/adminData';

export const dynamic = 'force-dynamic';

// Text that starts like a formula gets a leading ' so Excel and Sheets show it instead of running it.
const cell = (v: unknown) => { const raw = v == null ? '' : String(v), s = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (head: string[], rows: unknown[][]) => [head, ...rows].map((r) => r.map(cell).join(',')).join('\n') + '\n';
const file = (body: string, name: string, type: string) => new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8`, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' } });

/** Admin downloads: people, deals, listings (CSV) or a JSON backup. No emails, addresses or phone tokens. */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user || !(await isAdmin(user.id))) return new Response('Not found', { status: 404 });
  const kind = new URL(req.url).searchParams.get('kind') ?? 'people';
  const svc = admin(), day = new Date().toISOString().slice(0, 10);

  if (kind === 'people') {
    const ps = await loadPeople(svc);
    return file(csv(['handle', 'name', 'joined', 'last_seen', 'days_active_30', 'page_views_30', 'wants', 'drops', 'offers', 'claims', 'deals_as_hero', 'deals_as_fan', 'completed', 'in_progress', 'followers', 'saved_searches', 'phone_alerts', 'pitlog_linked', 'morning_email', 'reports_against', 'suspended', 'home_metro'],
      ps.map((p) => [p.handle, p.name, p.joined.slice(0, 10), p.last ?? '', p.days30, p.views30, p.wants, p.drops, p.offers, p.claims, p.dealsHero, p.dealsFan, p.done, p.live, p.followers, p.searches, p.push ? 'yes' : 'no', p.pitlog ? 'yes' : 'no', p.digestOff ? 'off' : 'on', p.reports, p.banned ? 'yes' : 'no', p.metro])),
      `merchbabes-people-${day}.csv`, 'text/csv');
  }
  if (kind === 'deals') {
    const [ds, ps] = await Promise.all([loadDeals(svc), every<{ id: string; handle: string }>((a, b) => svc.from('profiles').select('id,handle').range(a, b))]);
    const h = new Map(ps.map((p) => [p.id, p.handle]));
    return file(csv(['title', 'status', 'mode', 'hero', 'fan', 'agreed_usd', 'show_date', 'started', 'updated', 'stalled_reason', 'link'],
      ds.map((d) => [d.title, d.status, d.mode, h.get(d.seller_id) ?? '', h.get(d.buyer_id) ?? '', (d.item_cents / 100).toFixed(2), d.show_date ?? '', d.created_at.slice(0, 10), d.updated_at.slice(0, 10), d.stale ?? '', `https://merchbabes.com/orders/${d.id}`])),
      `merchbabes-deals-${day}.csv`, 'text/csv');
  }
  if (kind === 'listings') {
    const [ws, ds, ps] = await Promise.all([
      every<any>((a, b) => svc.from('wants').select('id,owner_id,artist,item,size,max_cents,show_name,show_date,city,status,created_at').range(a, b)),
      every<any>((a, b) => svc.from('drops').select('id,hero_id,artist,item,sizes,price_cents,qty,show_name,show_date,city,status,created_at').range(a, b)),
      every<{ id: string; handle: string }>((a, b) => svc.from('profiles').select('id,handle').range(a, b)),
    ]);
    const h = new Map(ps.map((p) => [p.id, p.handle]));
    return file(csv(['type', 'by', 'artist', 'item', 'size', 'price_usd', 'show', 'show_date', 'city', 'status', 'posted', 'link'], [
      ...ws.map((w) => ['want', h.get(w.owner_id) ?? '', w.artist, w.item, w.size ?? '', w.max_cents ? (w.max_cents / 100).toFixed(2) : '', w.show_name ?? '', w.show_date ?? '', w.city ?? '', w.status, w.created_at.slice(0, 10), `https://merchbabes.com/wants/${w.id}`]),
      ...ds.map((d) => ['drop', h.get(d.hero_id) ?? '', d.artist, d.item, (d.sizes ?? []).join(' '), (d.price_cents / 100).toFixed(2), d.show_name ?? '', d.show_date ?? '', d.city ?? '', d.status, d.created_at.slice(0, 10), `https://merchbabes.com/drops/${d.id}`]),
    ]), `merchbabes-listings-${day}.csv`, 'text/csv');
  }
  if (kind === 'backup') {
    const take = (t: string, cols: string) => every<any>((a, b) => svc.from(t).select(cols).range(a, b), 100000);
    const [profiles, wants, drops, offers, claims, orders, shows, reviews, follows, prices] = await Promise.all([
      take('profiles', 'id,handle,display_name,avatar_url,bio,home_metro,created_at,banned,is_admin'),
      take('wants', '*'), take('drops', '*'), take('offers', '*'), take('claims', '*'),
      take('orders', 'id,kind,mode,status,title,size,want_id,drop_id,buyer_id,seller_id,item_cents,total_cents,created_at,updated_at,released_at'),
      take('shows', '*').then((rows) => rows.filter((s: any) => s.source !== 'ticketmaster')),
      take('reviews', '*'), take('user_follows', '*'), take('merch_prices', '*'),
    ]);
    return file(JSON.stringify({ exported_at: new Date().toISOString(), note: 'No emails, shipping addresses or phone tokens. Imported Ticketmaster shows are left out (they re-import daily).', profiles, wants, drops, offers, claims, orders, shows, reviews, follows, merch_prices: prices }, null, 1),
      `merchbabes-backup-${day}.json`, 'application/json');
  }
  return new Response('Unknown export', { status: 400 });
}
