import Link from 'next/link';
import { admin } from '@/lib/supabase/admin';
import { loadPeople, etDay, type Person } from '@/lib/adminData';
import { setSuspended } from '@/app/actions/safety';
import { messagePerson } from '@/app/actions/admin';
import { SubmitButton } from '@/components/SubmitButton';
import { Banner } from '@/components/ui';
import { usd, fmtWhen } from '@/lib/format';

type SP = Record<string, string | string[] | undefined>;

/** Plain names for the page groups the counter records. */
export const SCREEN_NAMES: Record<string, string> = {
  '/': 'Board', '/shows': 'Shows & cons', '/shows/:id': 'A show', '/shows/:id/ask': 'Ask a hero', '/tonight': 'Show night', '/bands': 'Bands', '/bands/:band': 'A band', '/shop/:band': 'A band',
  '/wants/new': 'Post a want', '/wants/:id': 'A want', '/drops/new': 'Post a drop', '/drops/:id': 'A drop', '/orders': 'Orders', '/orders/:id': 'A deal',
  '/me': 'My Pass', '/me/edit': 'Edit profile', '/me/settings': 'Settings', '/u/:handle': 'Someone’s profile', '/people': 'People', '/notifications': 'Bell',
  '/login': 'Sign in', '/welcome': 'Welcome', '/rules': 'House rules', '/terms': 'Terms', '/privacy': 'Privacy', '/admin': 'Admin',
};
export const screenName = (k: string) => SCREEN_NAMES[k] ?? k;

export function lastSeen(d: string | null) {
  if (!d) return 'Not in 30 days';
  const n = Math.round((Date.parse(etDay()) - Date.parse(d)) / 864e5);
  return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`;
}

const SORTS: Record<string, [string, (a: Person, b: Person) => number]> = {
  last: ['Last seen', (a, b) => (b.last ?? '').localeCompare(a.last ?? '') || b.views30 - a.views30],
  days: ['Days active', (a, b) => b.days30 - a.days30 || b.views30 - a.views30],
  deals: ['Deals done', (a, b) => b.done - a.done || b.live - a.live],
  posts: ['Wants + drops', (a, b) => b.wants + b.drops - (a.wants + a.drops)],
  joined: ['Newest', (a, b) => b.joined.localeCompare(a.joined)],
  reports: ['Reported', (a, b) => b.reports - a.reports],
};

export async function AdminPeople({ sp, tabs }: { sp: SP; tabs: React.ReactNode }) {
  const svc = admin();
  const all = await loadPeople(svc);
  const q = (typeof sp.q === 'string' ? sp.q : '').trim().replace(/^@/, '').toLowerCase();
  const sort = typeof sp.sort === 'string' && SORTS[sp.sort] ? sp.sort : 'last';
  const only = typeof sp.only === 'string' ? sp.only : '';
  const open = typeof sp.open === 'string' ? sp.open : '';
  const FILTERS: Record<string, [string, (p: Person) => boolean]> = {
    active: ['Active this week', (p) => !!p.last && p.last >= etDay(Date.now() - 6 * 864e5)],
    heroes: ['Heroes', (p) => p.drops + p.offers + p.dealsHero > 0],
    fans: ['Fans', (p) => p.wants + p.claims + p.dealsFan > 0],
    unfinished: ['No handle yet', (p) => p.unfinished],
    suspended: ['Suspended', (p) => p.banned],
    reported: ['Reported', (p) => p.reports > 0],
  };
  const list = all.filter((p) => (!q || p.handle.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)) && (!FILTERS[only] || FILTERS[only][1](p))).sort(SORTS[sort][1]);
  const qs = (o: Record<string, string>) => { const u = new URLSearchParams({ tab: 'people', ...(q ? { q } : {}), sort, ...(only ? { only } : {}), ...o }); for (const [k, v] of [...u.entries()]) if (!v) u.delete(k); return `/admin?${u}`; };
  const here = qs(open ? { open } : {});

  let detail: React.ReactNode = null;
  const op = all.find((p) => p.id === open);
  if (op) {
    const [{ data: wants }, { data: drops }, { data: deals }] = await Promise.all([
      svc.from('wants').select('id,artist,item,status,created_at').eq('owner_id', op.id).order('created_at', { ascending: false }).limit(5),
      svc.from('drops').select('id,artist,item,status,created_at').eq('hero_id', op.id).order('created_at', { ascending: false }).limit(5),
      svc.from('orders').select('id,title,status,item_cents,created_at,seller_id').or(`buyer_id.eq.${op.id},seller_id.eq.${op.id}`).order('created_at', { ascending: false }).limit(8),
    ]);
    const scr = Object.entries(op.screens).sort((a, b) => b[1] - a[1]), max = scr[0]?.[1] ?? 1;
    detail = <div className="admpd">
      <div className="admkv">
        <span>Joined</span><b>{fmtWhen(op.joined)}</b><span>Last seen</span><b>{lastSeen(op.last)}</b>
        <span>Days active · 30</span><b>{op.days30}</b><span>Page views · 30</span><b>{op.views30}</b>
        <span>Wants · drops</span><b>{op.wants} · {op.drops}</b><span>Offers · claims</span><b>{op.offers} · {op.claims}</b>
        <span>Deals as hero · fan</span><b>{op.dealsHero} · {op.dealsFan}</b><span>Completed · in progress</span><b>{op.done} · {op.live}</b>
        <span>Phone alerts</span><b>{op.push ? 'On' : 'Off'}</b><span>Morning email</span><b>{op.digestOff ? 'Off' : 'On'}</b>
        <span>Pit Log</span><b>{op.pitlog ? 'Linked' : 'Not linked'}</b><span>Followers · saved searches</span><b>{op.followers} · {op.searches}</b>
        <span>Home</span><b>{op.metro || '—'}</b><span>Reports against them</span><b>{op.reports}</b>
      </div>
      <div className="lbl">Pages · last 30 days</div>
      {scr.length ? <div className="bars">{scr.slice(0, 12).map(([k, v]) => <div key={k} className="b"><span className="faint">{screenName(k)}</span><i style={{ width: `${(v / max) * 100}%` }} /><span>{v}</span></div>)}</div>
        : <p className="faint" style={{ margin: 0 }}>No page views recorded in the last 30 days (counting per account started with this update).</p>}
      {!!(wants?.length || drops?.length) && <><div className="lbl">Latest posts</div><div className="list">
        {(wants ?? []).map((w: any) => <Link key={w.id} className="li" href={`/wants/${w.id}`}><span>Want · {w.artist} — {w.item}</span><span className="mono faint">{w.status}</span></Link>)}
        {(drops ?? []).map((d: any) => <Link key={d.id} className="li" href={`/drops/${d.id}`}><span>Drop · {d.artist} — {d.item}</span><span className="mono faint">{d.status}</span></Link>)}
      </div></>}
      {!!deals?.length && <><div className="lbl">Latest deals</div><div className="list">{(deals as any[]).map((o) => (
        <Link key={o.id} className="li" href={`/orders/${o.id}`}><span>{o.seller_id === op.id ? 'Hero' : 'Fan'} · {o.title} · {usd(o.item_cents)}</span><span className="mono faint">{o.status.replace(/_/g, ' ')}</span></Link>))}</div></>}
      <form action={messagePerson.bind(null, op.id, here)} className="row" style={{ flexWrap: 'nowrap' }}>
        <label className="sr-only" htmlFor="pm">Message</label>
        <input className="inp" id="pm" name="body" maxLength={400} placeholder={`Message @${op.handle} (goes to their bell and phone)`} />
        <SubmitButton className="btn sm" pendingText="…">Send</SubmitButton>
      </form>
      <div className="row">
        <Link className="btn ghost sm" href={`/u/${op.handle}`}>Open profile</Link>
        {!op.isAdmin && <form action={setSuspended.bind(null, op.id, !op.banned, here)}><SubmitButton className={op.banned ? 'btn ghost sm' : 'btn danger sm'} pendingText="…">{op.banned ? 'Unsuspend' : 'Suspend'}</SubmitButton></form>}
      </div>
    </div>;
  }

  return (
    <div className="wrap page">
      <h1>Admin</h1>
      {tabs}
      <Banner sp={sp} />
      <form className="searchbar" action="/admin">
        <input type="hidden" name="tab" value="people" />{only && <input type="hidden" name="only" value={only} />}
        <label className="sr-only" htmlFor="uq">Find a person</label>
        <input className="inp" id="uq" name="q" defaultValue={q} placeholder="Find a person: name or @handle" autoComplete="off" />
        <label className="sr-only" htmlFor="us">Sort</label>
        <select className="inp" id="us" name="sort" defaultValue={sort} style={{ width: 'auto' }}>{Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <button className="btn ghost" type="submit">Go</button>
      </form>
      <div className="row" style={{ gap: 6 }}>
        <Link className={`btn sm ${!only ? '' : 'ghost'}`} href={qs({ only: '' })}>Everyone · {all.length}</Link>
        {Object.entries(FILTERS).map(([k, [l, f]]) => <Link key={k} className={`btn sm ${only === k ? '' : 'ghost'}`} href={qs({ only: k })}>{l} · {all.filter(f).length}</Link>)}
        <a className="btn ghost sm" href="/api/admin/export?kind=people" style={{ marginLeft: 'auto' }}>Download CSV</a>
      </div>
      <p className="faint" style={{ margin: 0, fontSize: 13 }}>{list.length} of {all.length} accounts. “Days” is days they opened the site in the last 30; pages are counted per signed-in account and kept 90 days. Tap a person for details.</p>
      <div className="admplist">{list.slice(0, 300).map((p) => {
        const isOpen = p.id === open;
        return <div key={p.id} className={`admp${isOpen ? ' open' : ''}`}>
          <Link className="admprow" href={isOpen ? qs({}) : qs({ open: p.id })} aria-expanded={isOpen} scroll={false}>
            <span className="person-av">{p.avatar ? <img src={p.avatar} alt="" loading="lazy" /> : p.name.replace('@', '').slice(0, 1).toUpperCase()}</span>
            <span className="admpt"><b>{p.name}</b><span className="faint">@{p.handle}{p.banned ? ' · suspended' : ''}{p.isAdmin ? ' · admin' : ''}{p.unfinished ? ' · no handle yet' : ''} · {lastSeen(p.last)}</span></span>
            <span className="admpn"><b>{p.days30}</b><span>days</span></span>
            <span className="admpn"><b>{p.wants + p.drops}</b><span>posts</span></span>
            <span className="admpn"><b>{p.done}</b><span>deals</span></span>
          </Link>
          {isOpen && detail}
        </div>;
      })}</div>
      {list.length > 300 && <p className="faint" style={{ margin: 0 }}>Showing the first 300. Search or filter to narrow it down.</p>}
    </div>
  );
}
