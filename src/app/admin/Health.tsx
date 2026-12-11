import Link from 'next/link';
import { admin } from '@/lib/supabase/admin';
import { errorGroups, errHint, handledSet, scamMessages } from '@/lib/adminData';
import { setHandled } from '@/app/actions/admin';
import { SubmitButton } from '@/components/SubmitButton';
import { Banner } from '@/components/ui';
import { fmtWhen } from '@/lib/format';
import { pushReady } from '@/lib/push';
import { pitlogReady } from '@/lib/pitlog';
import { screenName } from './People';

type SP = Record<string, string | string[] | undefined>;

/** Admin → Health: is everything running, what's breaking in people's browsers, and risky messages. */
export async function AdminHealth({ sp, tabs }: { sp: SP; tabs: React.ReactNode }) {
  const svc = admin();
  const handled = await handledSet(svc);
  const today = new Date().toISOString().slice(0, 10);
  const [groups, scams, lastSync, imported, { count: subs }, { count: links }] = await Promise.all([
    errorGroups(svc, handled), scamMessages(svc),
    svc.from('shows').select('synced_at').not('synced_at', 'is', null).order('synced_at', { ascending: false }).limit(1).then((r: any) => r.data?.[0]?.synced_at as string | undefined),
    svc.from('shows').select('id', { count: 'exact', head: true }).eq('source', 'ticketmaster').eq('status', 'listed').gte('starts_on', today).then((r: any) => r.count ?? 0),
    svc.from('push_subs').select('endpoint', { count: 'exact', head: true }),
    svc.from('pitlog_links').select('user_id', { count: 'exact', head: true }),
  ]);
  const syncAge = lastSync ? (Date.now() - new Date(lastSync).getTime()) / 3600e3 : null;
  const ids = [...new Set(scams.map((m) => m.author_id))];
  const { data: ps } = ids.length ? await svc.from('profiles').select('id,handle').in('id', ids) : { data: [] };
  const h = new Map(((ps ?? []) as { id: string; handle: string }[]).map((p) => [p.id, p.handle]));
  const open = typeof sp.open === 'string' ? sp.open : '';
  const showAll = sp.all === '1';
  const errs = groups.filter((g) => showAll || !g.handled);
  const ok = (on: boolean, yes: string, no: string) => <span className={`st ${on ? 'released' : 'disputed'}`}>{on ? yes : no}</span>;
  return (
    <div className="wrap page" style={{ maxWidth: 900 }}>
      <h1>Admin</h1>
      {tabs}
      <Banner sp={sp} />
      <div className="stats">
        {[['App errors · 24h', groups.reduce((a, g) => a + (Date.now() - new Date(g.last).getTime() < 864e5 ? g.n : 0), 0)], ['Error types · 7d', groups.length], ['Flagged messages · 7d', scams.length], ['Phone alert devices', subs ?? 0], ['Pit Log links', links ?? 0], ['Build', process.env.NEXT_PUBLIC_BUILD || '—']].map(([l, v]) => (
          <div key={String(l)}><b>{v}</b><span>{l}</span></div>))}
      </div>
      <section className="panel">
        <h3>Services</h3>
        <div className="admkv">
          <span>Daily show import</span><b>{ok(syncAge !== null && syncAge <= 30, 'Healthy', syncAge === null ? 'Not run yet' : 'Overdue')} {lastSync ? `Last saved ${fmtWhen(lastSync)} · ${imported} upcoming imported shows` : ''}</b>
          <span>Email (Resend)</span><b>{ok(!!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM), 'Set up', 'Missing key')}</b>
          <span>Phone alerts</span><b>{ok(pushReady(), 'Set up', 'Missing key')}</b>
          <span>Pit Log link</span><b>{ok(pitlogReady(), 'Set up', 'Missing secret')}</b>
        </div>
        {(syncAge === null || syncAge > 30) && <p className="dim" style={{ margin: 0 }}>Check GitHub → Actions → “Import shows”. It needs the TICKETMASTER_API_KEY and MB_IMPORT_TOKEN secrets.</p>}
      </section>

      <div className="row" style={{ justifyContent: 'space-between' }}><h2 id="errors">App errors · last 7 days</h2>
        <Link className="btn ghost sm" href={showAll ? '/admin?tab=health' : '/admin?tab=health&all=1'}>{showAll ? 'Hide handled' : `Show handled · ${groups.filter((g) => g.handled).length}`}</Link></div>
      <p className="faint" style={{ margin: 0, fontSize: 13 }}>Errors in people’s browsers, grouped by message, newest first. Tap one for who, which pages, browsers and builds, and the code location. Kept 30 days.</p>
      {errs.length ? errs.map((g) => {
        const isOpen = open === g.key, here = `/admin?tab=health${showAll ? '&all=1' : ''}`;
        return <div key={g.key} className="panel admerr">
          <Link href={isOpen ? here : `${here}&open=${g.key}`} scroll={false} style={{ textDecoration: 'none', color: 'inherit', display: 'grid', gap: 4 }}>
            <b style={{ overflowWrap: 'anywhere' }}>{g.msg}</b>
            <span className="faint" style={{ fontSize: 13 }}>{g.n}× · {g.people} {g.people === 1 ? 'person' : 'people'} · last {fmtWhen(g.last)}{g.handled ? ' · handled' : ''}</span>
          </Link>
          <div className="dim" style={{ fontSize: 14 }}>{errHint(g.msg)}</div>
          {isOpen && <div className="admkv">
            <span>People</span><b>{g.who.map((w) => `@${w}`).join(', ') || 'signed out'}</b>
            <span>Pages</span><b>{g.paths.map(([k, n]) => `${screenName(k)}${n > 1 ? ` (${n})` : ''}`).join(', ')}</b>
            <span>Browsers</span><b>{g.ua.map(([k, n]) => `${k}${n > 1 ? ` (${n})` : ''}`).join(', ')}</b>
            <span>Builds</span><b>{g.builds.map(([k, n]) => `${k}${n > 1 ? ` (${n})` : ''}`).join(', ')}{g.builds.some(([k]) => k === process.env.NEXT_PUBLIC_BUILD) ? ' · includes the current build' : ' · older builds only (probably already fixed)'}</b>
            <span>First seen</span><b>{fmtWhen(g.first)}</b>
          </div>}
          {isOpen && (g.stack ? <pre className="admstack">{g.stack}</pre> : <p className="faint" style={{ margin: 0 }}>No stack trace.</p>)}
          <form action={setHandled.bind(null, g.key, !g.handled, `/admin?tab=health${showAll ? '&all=1' : ''}`)}><SubmitButton className="btn ghost sm" pendingText="…">{g.handled ? 'Not handled' : 'Mark handled'}</SubmitButton></form>
        </div>;
      }) : <p className="dim" style={{ margin: 0 }}>No errors. 🤘</p>}

      <h2 id="flagged">Flagged messages · last 7 days</h2>
      <p className="faint" style={{ margin: 0, fontSize: 13 }}>Messages that got a scam warning in the thread (payment up front, Friends &amp; Family, gift cards, crypto, wire transfers, moving to another app). One isn’t proof; the same person again and again is worth a look.</p>
      {scams.length ? <div className="list">{scams.slice(0, 60).map((m) => {
        const k = `msg:${m.id}`;
        return <div key={m.id} className="li" style={{ alignItems: 'start', opacity: handled.has(k) ? 0.55 : 1 }}>
          <div style={{ minWidth: 0, display: 'grid', gap: 3 }}>
            <div className="s">{h.get(m.author_id) ? <Link className="who" href={`/admin?tab=people&q=${h.get(m.author_id)}`}>@{h.get(m.author_id)}</Link> : 'someone'} · {fmtWhen(m.created_at)} · <Link href={`/${m.thread_kind === 'order' ? 'orders' : `${m.thread_kind}s`}/${m.thread_id}`}>open thread</Link></div>
            <div style={{ overflowWrap: 'anywhere' }}>“{m.body.slice(0, 240)}”</div>
            <div className="s">Flagged: {m.why.join('; ')}</div>
          </div>
          <form action={setHandled.bind(null, k, !handled.has(k), '/admin?tab=health#flagged')}><SubmitButton className="btn ghost sm" pendingText="…">{handled.has(k) ? 'Undo' : 'Looked'}</SubmitButton></form>
        </div>;
      })}</div> : <p className="dim" style={{ margin: 0 }}>None this week.</p>}
    </div>
  );
}
