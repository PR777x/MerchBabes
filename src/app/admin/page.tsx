import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/supabase/server';
import { admin, isAdmin } from '@/lib/supabase/admin';
import { adminDirectResolve, adminResolve } from '@/app/actions/orders';
import { resolveReport, setListingRemoved, setSuspended } from '@/app/actions/safety';
import { usd, fmtWhen, ago } from '@/lib/format';
import { cleanSearch } from '@/lib/board';
import { Banner, Stamp } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import type { Order } from '@/lib/types';
import { AdminTraffic } from './Traffic';
import { AdminPeople } from './People';
import { AdminDeals } from './Deals';
import { AdminTools } from './Tools';
import { AdminHealth } from './Health';
import { AdminChanges } from './Changes';
import { errorGroups, handledSet, loadDeals, scamMessages, unmatchedWants, every, etDay } from '@/lib/adminData';

export default async function Admin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/admin');
  if (!(await isAdmin(user.id))) notFound();
  const sp = await searchParams;
  const legacy = sp.tab === 'users' ? 'people' : sp.tab;
  const tab = ['people', 'deals', 'listings', 'traffic', 'health', 'changes', 'tools'].includes(String(legacy)) ? String(legacy) : 'queue';
  const svc = admin();
  const tabs = (
    <nav className="tabs tabs-grid" aria-label="Admin">
      {[['queue', 'Overview'], ['people', 'People'], ['deals', 'Deals'], ['listings', 'Listings'], ['traffic', 'Traffic'], ['health', 'Health'], ['changes', 'Changes'], ['tools', 'Tools']].map(([k, l]) => (
        <Link key={k} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} href={k === 'queue' ? '/admin' : `/admin?tab=${k}`}>{l}</Link>))}
    </nav>
  );
  if (tab === 'people') return <AdminPeople sp={sp} tabs={tabs} />;
  if (tab === 'deals') return <AdminDeals sp={sp} tabs={tabs} />;
  if (tab === 'health') return <AdminHealth sp={sp} tabs={tabs} />;
  if (tab === 'tools') return <AdminTools sp={sp} tabs={tabs} />;
  if (tab === 'changes') return <AdminChanges sp={sp} tabs={tabs} />;
  if (tab === 'listings') return <AdminListings sp={sp} tabs={tabs} />;
  if (tab === 'traffic') return <AdminTraffic tabs={tabs} />;
  const count = async (q: any) => (await q).count ?? 0;
  const [nUsers, nSuspended, nWants, nDrops, nOrders, nDone] = await Promise.all([
    count(svc.from('profiles').select('id', { count: 'exact', head: true })),
    count(svc.from('profiles').select('id', { count: 'exact', head: true }).eq('banned', true)),
    count(svc.from('wants').select('id', { count: 'exact', head: true }).eq('status', 'open')),
    count(svc.from('drops').select('id', { count: 'exact', head: true }).eq('status', 'available')),
    count(svc.from('orders').select('id', { count: 'exact', head: true })),
    count(svc.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'released')),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const [lastSync, nImported, nBands] = await Promise.all([
    svc.from('shows').select('synced_at').not('synced_at', 'is', null).order('synced_at', { ascending: false }).limit(1).then((r: any) => r.data?.[0]?.synced_at as string | undefined),
    count(svc.from('shows').select('id', { count: 'exact', head: true }).eq('source', 'ticketmaster').eq('status', 'listed').gte('starts_on', today)),
    count(svc.from('artists').select('key', { count: 'exact', head: true })),
  ]);
  const syncAge = lastSync ? (Date.now() - new Date(lastSync).getTime()) / 3600e3 : null;
  const hourAgo = new Date(Date.now() - 3600e3).toISOString();
  const [{ data: disputed }, { data: stuck }, { data: reports }] = await Promise.all([
    svc.from('orders').select('*').eq('status', 'disputed').order('updated_at'),
    svc.from('orders').select('*').in('status', ['releasing', 'refunding']).lt('updated_at', hourAgo),
    svc.from('reports').select('id,target_kind,target_id,reason,created_at').eq('status', 'open').order('created_at').limit(50),
  ]);
  // Needs attention + at a glance
  const handled = await handledSet(svc);
  const since7 = etDay(Date.now() - 6 * 864e5), since30 = etDay(Date.now() - 29 * 864e5), weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
  const [deals, errs, scams, unmatched, actRows, nNewWeek, nUnfinished, { count: nPush }, { count: nLinks }, { count: nFollows }, { count: nSearches }, { data: locked }, { data: rejected }] = await Promise.all([
    loadDeals(svc), errorGroups(svc, handled), scamMessages(svc), unmatchedWants(svc),
    every<{ user_id: string; day: string }>((a, b) => svc.from('user_screens').select('user_id,day').gte('day', since30).range(a, b), 100000),
    count(svc.from('profiles').select('id', { count: 'exact', head: true }).gte('created_at', weekAgo)),
    count(svc.from('profiles').select('id', { count: 'exact', head: true }).like('handle', 'fan\_%')),
    svc.from('push_subs').select('user_id', { count: 'exact', head: true }),
    svc.from('pitlog_links').select('user_id', { count: 'exact', head: true }),
    svc.from('user_follows').select('follower', { count: 'exact', head: true }),
    svc.from('saved_searches').select('id', { count: 'exact', head: true }),
    svc.from('handoff_codes').select('order_id').gte('tries', 5).limit(50),
    svc.from('photo_checks').select('order_id').eq('status', 'rejected').gte('created_at', weekAgo).limit(50),
  ]);
  const active = (from: string) => new Set(actRows.filter((r) => r.day >= from).map((r) => r.user_id)).size;
  const stalled = deals.filter((d) => d.stale && !handled.has(`deal:${d.id}`));
  const liveDeals = deals.filter((d) => ['awaiting_handoff', 'handed_off', 'awaiting_payment', 'paid', 'shipped', 'delivered'].includes(d.status)).length;
  const offN = deals.filter((d) => ['cancelled', 'refunded'].includes(d.status)).length;
  const rate = nDone + offN ? Math.round((nDone / (nDone + offN)) * 100) : null;
  const errs24 = errs.filter((g) => !g.handled && Date.now() - new Date(g.last).getTime() < 864e5);
  const scamsOpen = scams.filter((m) => !handled.has(`msg:${m.id}`));
  type Att = [href: string, icon: string, title: string, sub: string];
  const att: Att[] = [];
  if (reports?.length) att.push(['#reports', '🚩', `${reports.length} open report${reports.length > 1 ? 's' : ''}`, 'Review below']);
  if (disputed?.length) att.push(['#disputes', '⚖️', `${disputed.length} disputed deal${disputed.length > 1 ? 's' : ''}`, 'Read the thread, then complete or cancel']);
  if (stalled.length) att.push(['/admin?tab=deals&view=stalled', '⏳', `${stalled.length} deal${stalled.length > 1 ? 's' : ''} need a nudge`, stalled[0].stale ?? '']);
  if (unmatched.length) att.push(['#unmatched', '🎟️', `${unmatched.length} want${unmatched.length > 1 ? 's' : ''} for shows in the next 3 days with no offers`, 'Fans likely to go unhelped. Share them or ping heroes who are going']);
  if (scamsOpen.length) att.push(['/admin?tab=health#flagged', '🕵️', `${scamsOpen.length} flagged message${scamsOpen.length > 1 ? 's' : ''} this week`, 'Payment up front, gift cards, moving off-site…']);
  if (locked?.length) att.push(['/admin?tab=deals&view=live', '🔒', `${locked.length} hand-off code${locked.length > 1 ? 's' : ''} locked after 5 wrong tries`, 'Could be a typo, or someone without the item']);
  if (rejected?.length) att.push(['/admin?tab=deals&view=live', '📷', `${rejected.length} photo check${rejected.length > 1 ? 's' : ''} rejected this week`, 'Hero showed the wrong item; usually sorted in the thread']);
  if (errs24.length) att.push(['/admin?tab=health#errors', '⚠️', `${errs24.reduce((a, g) => a + g.n, 0)} app error${errs24.length > 1 ? 's' : ''} in the last day`, errs24[0].msg.slice(0, 90)]);
  const { data: logRows, error: logErr } = await svc.from('migration_log').select('name');
  const shippedSql = (process.env.MB_MIGRATIONS || '').split(',').filter(Boolean);
  const sqlWaiting = logErr ? [] : shippedSql.filter((m) => !(logRows ?? []).some((r: { name: string }) => r.name === m));
  if (logErr) att.push(['/admin?tab=changes#sql', '🗄️', 'Start tracking SQL files', 'Paste 0017_migration_log.sql into Supabase → SQL Editor']);
  if (sqlWaiting.length) att.push(['/admin?tab=changes#sql', '🗄️', `${sqlWaiting.length} SQL file${sqlWaiting.length > 1 ? 's' : ''} not run in Supabase yet`, sqlWaiting.join(', ')]);
  if (syncAge === null || syncAge > 30) att.push(['/admin?tab=health', '📅', 'Daily show import is overdue', lastSync ? `Last saved ${fmtWhen(lastSync)}` : 'Never ran']);
  type Rep = { id: string; target_kind: 'want' | 'drop' | 'user' | 'show'; target_id: string; reason: string; created_at: string };
  const openReports = (reports ?? []) as Rep[];
  const card = (o: Order, actions: boolean) => (
    <div key={o.id} className="panel">
      <div className="row" style={{ justifyContent: 'space-between' }}><Link href={`/orders/${o.id}`} style={{ fontWeight: 600 }}>{o.title}</Link><Stamp s={o.status} /></div>
      <div className="dim" style={{ fontSize: 14 }}>{o.mode === 'direct' ? `Beta direct deal · agreed ${usd(o.item_cents)}` : `Paid ${usd(o.total_cents)} · hero gets ${usd(o.item_cents)}`} · tracking {o.tracking_number ?? 'none'} · updated {fmtWhen((o as Order & { updated_at: string }).updated_at)}</div>
      {o.dispute_reason && <div className="notice" style={{ margin: 0 }}><b>Reason:</b> {o.dispute_reason}</div>}
      {actions && o.mode === 'direct' && <div className="row">
        <span className="dim" style={{ fontSize: 14 }}>No money is held on direct deals. Read the thread, then:</span>
        <form action={adminDirectResolve.bind(null, o.id, 'cancel')}><SubmitButton className="btn danger sm" pendingText="…">Cancel deal</SubmitButton></form>
        <form action={adminDirectResolve.bind(null, o.id, 'complete')}><SubmitButton className="btn ok sm" pendingText="…">Mark complete</SubmitButton></form>
      </div>}
      {actions && o.mode !== 'direct' && <div className="row">
        <form action={adminResolve.bind(null, o.id, 'refund')}><SubmitButton className="btn danger sm" pendingText="Refunding…">Refund fan in full</SubmitButton></form>
        <form action={adminResolve.bind(null, o.id, 'release')}><SubmitButton className="btn ok sm" pendingText="Paying…">Pay the hero</SubmitButton></form>
      </div>}
    </div>
  );
  return (
    <div className="wrap page">
      <h1>Admin</h1>
      {tabs}
      <Banner sp={sp} />
      <h2>Needs attention</h2>
      {att.length ? <div className="admatt">{att.map(([href, ic, a, b]) => (
        <Link key={a} className="admcard" href={href}><span aria-hidden="true" className="admic">{ic}</span><span style={{ minWidth: 0, display: 'grid', gap: 2 }}><b>{a}</b>{b && <span className="faint" style={{ fontSize: 13 }}>{b}</span>}</span></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>Nothing right now. 🤘</p>}
      <h2>At a glance</h2>
      <p className="faint" style={{ margin: 0, fontSize: 13 }}>Tap a number for the people or deals behind it.</p>
      <div className="stats admtiles">
        {([['Accounts', nUsers, '/admin?tab=people&sort=joined'], ['New this week', nNewWeek, '/admin?tab=people&sort=joined'], ['Active · 7 days', active(since7), '/admin?tab=people&only=active'], ['Active · 30 days', active(since30), '/admin?tab=people&sort=days'],
          ['No handle yet', nUnfinished, '/admin?tab=people&only=unfinished'], ['Suspended', nSuspended, '/admin?tab=people&only=suspended'], ['Open wants', nWants, '/admin?tab=listings&kind=wants'], ['Live drops', nDrops, '/admin?tab=listings&kind=drops'],
          ['Deals in progress', liveDeals, '/admin?tab=deals&view=live'], ['Deals completed', nDone, '/admin?tab=deals&view=done'], ['Finish rate', rate === null ? '—' : `${rate}%`, '/admin?tab=deals&view=all'], ['Phone alert devices', nPush ?? 0, '/admin?tab=health'],
          ['Pit Log links', nLinks ?? 0, '/admin?tab=people'], ['Follows', nFollows ?? 0, '/admin?tab=people&sort=deals'], ['Saved searches', nSearches ?? 0, '/admin?tab=people'], ['Imported shows', nImported, '/admin?tab=health']] as [string, number | string, string][]).map(([l, v, href]) => (
          <Link key={l} href={href}><b>{v}</b><span>{l}</span></Link>))}
      </div>
      {!!unmatched.length && <section id="unmatched" style={{ display: 'grid', gap: 10 }}>
        <h2>Wants with no offers · shows in the next 3 days</h2>
        <div className="list">{unmatched.map((w) => <Link key={w.id} className="li" href={`/wants/${w.id}`}><div style={{ minWidth: 0 }}><div style={{ fontWeight: 600 }}>{w.artist} — {w.item}</div><div className="s">{w.show_name} · {w.show_date}</div></div><span className="mono faint">Open →</span></Link>)}</div>
      </section>}
      <h2 id="reports">Reports · {openReports.length}</h2>
      {openReports.length ? openReports.map((r) => (
        <div key={r.id} className="panel">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            {r.target_kind === 'user' ? <span style={{ fontWeight: 600 }}>A person</span> : <Link href={`/${r.target_kind}s/${r.target_id}`} style={{ fontWeight: 600 }}>Reported {r.target_kind} →</Link>}
            <span className="mono faint">{fmtWhen(r.created_at)}</span>
          </div>
          <div className="notice" style={{ margin: 0 }}>{r.reason}</div>
          <div className="row">
            {r.target_kind !== 'user' && <form action={resolveReport.bind(null, r.id, 'remove')}><SubmitButton className="btn danger sm" pendingText="Removing…">Remove listing</SubmitButton></form>}
            <form action={resolveReport.bind(null, r.id, 'ban')}><SubmitButton className="btn danger sm" pendingText="Suspending…">Suspend the poster</SubmitButton></form>
            <form action={resolveReport.bind(null, r.id, 'dismiss')}><SubmitButton className="btn ghost sm" pendingText="…">Dismiss</SubmitButton></form>
          </div>
        </div>)) : <p className="dim" style={{ margin: 0 }}>No open reports.</p>}
      <h2 id="disputes">Disputes · {disputed?.length ?? 0}</h2>
      {disputed?.length ? (disputed as Order[]).map((o) => card(o, true)) : <p className="dim" style={{ margin: 0 }}>No open disputes.</p>}
      <h2>Stuck payouts or refunds · {stuck?.length ?? 0}</h2>
      <p className="faint" style={{ margin: 0, fontSize: 13 }}>The daily job retries these. Check the Stripe dashboard if one stays here.</p>
      {stuck?.length ? (stuck as Order[]).map((o) => card(o, true)) : <p className="dim" style={{ margin: 0 }}>Nothing stuck.</p>}
    </div>
  );
}

type SP = Record<string, string | string[] | undefined>;

async function AdminListings({ sp, tabs }: { sp: SP; tabs: React.ReactNode }) {
  const svc = admin();
  const kind = sp.kind === 'drops' ? 'drops' : sp.kind === 'shows' ? 'shows' : 'wants';
  const q = cleanSearch(typeof sp.q === 'string' ? sp.q : '');
  let qb: any = kind === 'wants'
    ? svc.from('wants').select('id,artist,item,status,created_at,owner_id')
    : kind === 'drops'
    ? svc.from('drops').select('id,artist,item,status,created_at,hero_id')
    : svc.from('shows').select('id,artist:name,item:city,status,created_at,owner_id:created_by').eq('source', 'user');
  if (q) qb = kind === 'shows' ? qb.or(`name.ilike.*${q}*,city.ilike.*${q}*`) : qb.or(`artist.ilike.*${q}*,item.ilike.*${q}*`);
  const { data } = await qb.order('created_at', { ascending: false }).limit(100);
  const rows = (data ?? []) as { id: string; artist: string; item: string; status: string; created_at: string; owner_id?: string; hero_id?: string }[];
  const ids = [...new Set(rows.map((r) => r.owner_id ?? r.hero_id).filter(Boolean))] as string[];
  const { data: ps } = ids.length ? await svc.from('profiles').select('id,handle').in('id', ids) : { data: [] };
  const handle = Object.fromEntries(((ps ?? []) as { id: string; handle: string }[]).map((p) => [p.id, p.handle]));
  const here = `/admin?tab=listings&kind=${kind}`;
  return (
    <div className="wrap page">
      <h1>Admin</h1>
      {tabs}
      <Banner sp={sp} />
      <form className="searchbar" action="/admin"><input type="hidden" name="tab" value="listings" /><input type="hidden" name="kind" value={kind} />
        <label className="sr-only" htmlFor="lq">Search listings</label><input className="inp" id="lq" name="q" defaultValue={q} placeholder={kind === 'shows' ? 'Show name or city' : 'Band or item'} />
        <button className="btn ghost" type="submit">Search</button></form>
      <div className="row"><Link className={`btn sm ${kind === 'wants' ? '' : 'ghost'}`} href="/admin?tab=listings&kind=wants">Wants</Link><Link className={`btn sm ${kind === 'drops' ? '' : 'ghost'}`} href="/admin?tab=listings&kind=drops">Drops</Link><Link className={`btn sm ${kind === 'shows' ? '' : 'ghost'}`} href="/admin?tab=listings&kind=shows">Shows</Link></div>
      <div className="list">{rows.map((r) => {
        const owner = r.owner_id ?? r.hero_id ?? '';
        const k = kind === 'wants' ? 'want' : kind === 'shows' ? 'show' : 'drop';
        return (
          <div key={r.id} className="li">
            <div><Link href={`/${kind}/${r.id}`} style={{ fontWeight: 600 }}>{r.artist} — {r.item}</Link><div className="s">by {handle[owner] ? <Link className="who" href={`/u/${handle[owner]}`}>@{handle[owner]}</Link> : 'unknown'} · {ago(r.created_at)}</div></div>
            <div className="row"><Stamp s={r.status} />
              {r.status === 'removed'
                ? <form action={setListingRemoved.bind(null, k, r.id, false, here)}><SubmitButton className="btn ghost sm" pendingText="…">Restore</SubmitButton></form>
                : ['open', 'available', 'closed', 'cancelled', 'listed'].includes(r.status) && <form action={setListingRemoved.bind(null, k, r.id, true, here)}><SubmitButton className="btn danger sm" pendingText="…">Remove</SubmitButton></form>}
            </div>
          </div>);
      })}</div>
    </div>
  );
}
