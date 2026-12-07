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

export default async function Admin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/admin');
  if (!(await isAdmin(user.id))) notFound();
  const sp = await searchParams;
  const tab = ['users', 'listings', 'traffic'].includes(String(sp.tab)) ? String(sp.tab) : 'queue';
  const svc = admin();
  const tabs = (
    <nav className="tabs" aria-label="Admin">
      {[['queue', 'Queue & stats'], ['traffic', 'Traffic'], ['users', 'Users'], ['listings', 'Listings']].map(([k, l]) => (
        <Link key={k} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} href={k === 'queue' ? '/admin' : `/admin?tab=${k}`}>{l}</Link>))}
    </nav>
  );
  if (tab === 'users') return <AdminUsers sp={sp} tabs={tabs} />;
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
  const [{ data: disputed }, { data: stuck }, { data: failures }, { data: recent }, { data: reports }] = await Promise.all([
    svc.from('orders').select('*').eq('status', 'disputed').order('updated_at'),
    svc.from('orders').select('*').in('status', ['releasing', 'refunding']).lt('updated_at', hourAgo),
    svc.from('order_events').select('order_id,type,detail,created_at').in('type', ['release_failed', 'refund_failed', 'chargeback', 'late_payment_refunded']).order('created_at', { ascending: false }).limit(20),
    svc.from('orders').select('*').order('created_at', { ascending: false }).limit(30),
    svc.from('reports').select('id,target_kind,target_id,reason,created_at').eq('status', 'open').order('created_at').limit(50),
  ]);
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
      <div className="stats">
        {[['Users', nUsers], ['Suspended', nSuspended], ['Open wants', nWants], ['Live drops', nDrops], ['Orders', nOrders], ['Completed', nDone]].map(([l, v]) => (
          <div key={String(l)}><b>{v}</b><span>{l}</span></div>))}
      </div>
      <section className="panel">
        <div className="row" style={{ justifyContent: 'space-between' }}><h3>Daily tour-date import</h3>
          <span className={`st ${syncAge === null ? 'disputed' : syncAge > 30 ? 'claimed' : 'released'}`}>{syncAge === null ? 'Not run yet' : syncAge > 30 ? 'Overdue' : 'Healthy'}</span></div>
        <p className="dim" style={{ margin: 0 }}>{lastSync ? `Last saved ${fmtWhen(lastSync)} · ${nImported} upcoming imported shows · ${nBands} band profiles.` : 'No imported shows yet.'}
          {(syncAge === null || syncAge > 30) && ' Check GitHub → Actions → “Import shows”. It needs the TICKETMASTER_API_KEY and MB_IMPORT_TOKEN secrets.'}</p>
      </section>
      <h2>Reports · {openReports.length}</h2>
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
      <h2>Disputes · {disputed?.length ?? 0}</h2>
      {disputed?.length ? (disputed as Order[]).map((o) => card(o, true)) : <p className="dim" style={{ margin: 0 }}>No open disputes.</p>}
      <h2>Stuck payouts or refunds · {stuck?.length ?? 0}</h2>
      <p className="faint" style={{ margin: 0, fontSize: 13 }}>The daily job retries these. Check the Stripe dashboard if one stays here.</p>
      {stuck?.length ? (stuck as Order[]).map((o) => card(o, true)) : <p className="dim" style={{ margin: 0 }}>Nothing stuck.</p>}
      <h2>Alerts</h2>
      {failures?.length ? <div className="list">{(failures as { order_id: string; type: string; detail: { message?: string }; created_at: string }[]).map((f, i) => (
        <Link key={i} className="li" href={`/orders/${f.order_id}`}><div><div style={{ fontWeight: 600 }}>{f.type.replace(/_/g, ' ')}</div><div className="s">{f.detail?.message ?? ''}</div></div><span className="mono faint">{fmtWhen(f.created_at)}</span></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>No alerts.</p>}
      <h2>Recent orders</h2>
      <div className="list">{((recent ?? []) as Order[]).map((o) => (
        <Link key={o.id} className="li" href={`/orders/${o.id}`}><div><div style={{ fontWeight: 600 }}>{o.title}</div><div className="s">{usd(o.total_cents)} · {fmtWhen(o.created_at)}</div></div><Stamp s={o.status} /></Link>))}</div>
    </div>
  );
}

type SP = Record<string, string | string[] | undefined>;

async function AdminUsers({ sp, tabs }: { sp: SP; tabs: React.ReactNode }) {
  const svc = admin();
  const q = cleanSearch(typeof sp.q === 'string' ? sp.q : '');
  let qb = svc.from('profiles').select('id,handle,display_name,home_metro,created_at,banned,is_admin,payouts_ready').order('created_at', { ascending: false }).limit(100);
  if (q) qb = qb.or(`handle.ilike.*${q}*,display_name.ilike.*${q}*`);
  if (sp.only === 'suspended') qb = qb.eq('banned', true);
  const { data } = await qb;
  const users = (data ?? []) as { id: string; handle: string; display_name: string; home_metro: string; created_at: string; banned: boolean; is_admin: boolean; payouts_ready: boolean }[];
  const here = `/admin?tab=users${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  return (
    <div className="wrap page">
      <h1>Admin</h1>
      {tabs}
      <Banner sp={sp} />
      <form className="searchbar" action="/admin">
        <input type="hidden" name="tab" value="users" />
        <label className="sr-only" htmlFor="uq">Search users</label>
        <input className="inp" id="uq" name="q" defaultValue={q} placeholder="Search handle or name" />
        <button className="btn ghost" type="submit">Search</button>
        <Link className="btn ghost" href="/admin?tab=users&only=suspended">Suspended only</Link>
      </form>
      <div className="list">{users.map((u) => (
        <div key={u.id} className="li">
          <div><div style={{ fontWeight: 600 }}><Link className="who" href={`/u/${u.handle}`}>{u.display_name || `@${u.handle}`}</Link> <span className="mono faint">@{u.handle}</span></div>
            <div className="s">Joined {ago(u.created_at)}{u.home_metro ? ` · ${u.home_metro}` : ''}{u.payouts_ready ? ' · payouts ready' : ''}{u.is_admin ? ' · admin' : ''}</div></div>
          <div className="row">
            {u.banned && <span className="st disputed">Suspended</span>}
            {!u.is_admin && <form action={setSuspended.bind(null, u.id, !u.banned, here)}><SubmitButton className={u.banned ? 'btn ghost sm' : 'btn danger sm'} pendingText="…">{u.banned ? 'Unsuspend' : 'Suspend'}</SubmitButton></form>}
          </div>
        </div>))}</div>
      {!users.length && <p className="dim" style={{ margin: 0 }}>No users match.</p>}
    </div>
  );
}

async function AdminListings({ sp, tabs }: { sp: SP; tabs: React.ReactNode }) {
  const svc = admin();
  const kind = sp.kind === 'drops' ? 'drops' : sp.kind === 'shows' ? 'shows' : 'wants';
  const { data } = kind === 'wants'
    ? await svc.from('wants').select('id,artist,item,status,created_at,owner_id').order('created_at', { ascending: false }).limit(60)
    : kind === 'drops'
    ? await svc.from('drops').select('id,artist,item,status,created_at,hero_id').order('created_at', { ascending: false }).limit(60)
    : await svc.from('shows').select('id,artist:name,item:city,status,created_at,owner_id:created_by').order('created_at', { ascending: false }).limit(60);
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
