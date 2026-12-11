import Link from 'next/link';
import { admin } from '@/lib/supabase/admin';
import { loadDeals, handledSet, type Deal } from '@/lib/adminData';
import { nudgeDeal, setHandled } from '@/app/actions/admin';
import { adminDirectResolve } from '@/app/actions/orders';
import { SubmitButton } from '@/components/SubmitButton';
import { Banner, Stamp } from '@/components/ui';
import { usd, ago, fmtWhen } from '@/lib/format';

type SP = Record<string, string | string[] | undefined>;

const VIEWS: Record<string, [string, (d: Deal, h: Set<string>) => boolean]> = {
  stalled: ['Needs a nudge', (d, h) => !!d.stale && !h.has(`deal:${d.id}`)],
  live: ['In progress', (d) => ['awaiting_handoff', 'handed_off', 'awaiting_payment', 'paid', 'label_created', 'shipped', 'delivered', 'releasing'].includes(d.status)],
  disputed: ['Disputed', (d) => d.status === 'disputed'],
  done: ['Completed', (d) => d.status === 'released'],
  off: ['Called off', (d) => ['cancelled', 'refunded'].includes(d.status)],
  all: ['All', () => true],
};

/** Admin → Deals: every exchange, which ones stalled, and the hand-off tools (codes, photo checks) each used. */
export async function AdminDeals({ sp, tabs }: { sp: SP; tabs: React.ReactNode }) {
  const svc = admin();
  const [deals, handled] = await Promise.all([loadDeals(svc), handledSet(svc)]);
  const view = typeof sp.view === 'string' && VIEWS[sp.view] ? sp.view : 'stalled';
  const list = deals.filter((d) => VIEWS[view][1](d, handled));
  const shown = list.slice(0, 150);
  const ids = [...new Set(shown.flatMap((d) => [d.buyer_id, d.seller_id]))];
  const orderIds = shown.map((d) => d.id);
  const [{ data: ps }, { data: codes }, { data: checks }, { data: events }] = await Promise.all([
    ids.length ? svc.from('profiles').select('id,handle').in('id', ids) : Promise.resolve({ data: [] }),
    orderIds.length ? svc.from('order_events').select('order_id').eq('type', 'handoff_code_verified').in('order_id', orderIds) : Promise.resolve({ data: [] }),
    orderIds.length ? svc.from('photo_checks').select('order_id,status').in('order_id', orderIds) : Promise.resolve({ data: [] }),
    svc.from('order_events').select('order_id,type,detail,created_at').in('type', ['release_failed', 'refund_failed', 'chargeback', 'late_payment_refunded']).order('created_at', { ascending: false }).limit(20),
  ]);
  const h = new Map(((ps ?? []) as { id: string; handle: string }[]).map((p) => [p.id, p.handle]));
  const coded = new Set((codes ?? []).map((c: { order_id: string }) => c.order_id));
  const pc = new Map<string, string[]>(); for (const c of (checks ?? []) as { order_id: string; status: string }[]) pc.set(c.order_id, [...(pc.get(c.order_id) ?? []), c.status]);
  const who = (id: string) => h.get(id) ? <Link className="who" href={`/u/${h.get(id)}`}>@{h.get(id)}</Link> : <span>someone</span>;
  const here = `/admin?tab=deals&view=${view}`;
  const done = deals.filter((d) => d.status === 'released').length, off = deals.filter((d) => ['cancelled', 'refunded'].includes(d.status)).length;
  const rate = done + off ? Math.round((done / (done + off)) * 100) : null;
  return (
    <div className="wrap page">
      <h1>Admin</h1>
      {tabs}
      <Banner sp={sp} />
      <div className="stats">
        {[['Deals', deals.length], ['In progress', deals.filter(VIEWS.live[1] as any).length], ['Completed', done], ['Finish rate', rate === null ? '—' : `${rate}%`], ['Need a nudge', deals.filter((d) => VIEWS.stalled[1](d, handled)).length], ['Agreed value', usd(deals.filter((d) => d.status === 'released').reduce((a, d) => a + d.item_cents, 0))]].map(([l, v]) => (
          <div key={String(l)}><b>{v}</b><span>{l}</span></div>))}
      </div>
      <div className="row" style={{ gap: 6 }}>{Object.entries(VIEWS).map(([k, [l, f]]) => (
        <Link key={k} className={`btn sm ${view === k ? '' : 'ghost'}`} href={`/admin?tab=deals&view=${k}`}>{l} · {deals.filter((d) => f(d, handled)).length}</Link>))}
        <a className="btn ghost sm" href="/api/admin/export?kind=deals" style={{ marginLeft: 'auto' }}>Download CSV</a></div>
      {view === 'stalled' && <p className="faint" style={{ margin: 0, fontSize: 13 }}>Direct deals not handed over 2+ days after the show (or 14 days with no show date), and hand-offs the fan hasn’t confirmed in 3 days. “Nudge both” sends each person a reminder and clears it from this list.</p>}
      {shown.length ? <div className="list">{shown.map((d) => {
        const checksFor = pc.get(d.id) ?? [];
        return <div key={d.id} className="li" style={{ alignItems: 'start' }}>
          <div style={{ minWidth: 0, display: 'grid', gap: 3 }}>
            <Link href={`/orders/${d.id}`} style={{ fontWeight: 600 }}>{d.title}</Link>
            <div className="s">Hero {who(d.seller_id)} → fan {who(d.buyer_id)} · {usd(d.item_cents)} · started {ago(d.created_at)}{d.show_date ? ` · show ${d.show_date}` : ''} · updated {fmtWhen(d.updated_at)}</div>
            <div className="s">{coded.has(d.id) ? 'Completed with hand-off code' : ''}{checksFor.length ? `${coded.has(d.id) ? ' · ' : ''}Photo checks: ${checksFor.join(', ')}` : ''}</div>
            {d.stale && <div className="notice" style={{ margin: 0 }}>{d.stale}</div>}
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Stamp s={d.status} />
            {d.stale && <form action={nudgeDeal.bind(null, d.id, here)}><SubmitButton className="btn sm" pendingText="…">Nudge both</SubmitButton></form>}
            {d.stale && <form action={setHandled.bind(null, `deal:${d.id}`, true, here)}><SubmitButton className="btn ghost sm" pendingText="…">Leave it</SubmitButton></form>}
            {d.mode === 'direct' && ['awaiting_handoff', 'handed_off', 'disputed'].includes(d.status) && <>
              <form action={adminDirectResolve.bind(null, d.id, 'complete')}><SubmitButton className="btn ok sm" pendingText="…">Mark complete</SubmitButton></form>
              <form action={adminDirectResolve.bind(null, d.id, 'cancel')}><SubmitButton className="btn danger sm" pendingText="…">Cancel</SubmitButton></form>
            </>}
          </div>
        </div>;
      })}</div> : <p className="dim" style={{ margin: 0 }}>Nothing here.</p>}
      {list.length > 150 && <p className="faint" style={{ margin: 0 }}>Showing the newest 150 of {list.length}. The CSV has all of them.</p>}
      <h2>Payment alerts</h2>
      {events?.length ? <div className="list">{(events as { order_id: string; type: string; detail: { message?: string }; created_at: string }[]).map((f, i) => (
        <Link key={i} className="li" href={`/orders/${f.order_id}`}><div><div style={{ fontWeight: 600 }}>{f.type.replace(/_/g, ' ')}</div><div className="s">{f.detail?.message ?? ''}</div></div><span className="mono faint">{fmtWhen(f.created_at)}</span></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>None. (Only paid deals can have these; beta deals are direct.)</p>}
    </div>
  );
}
