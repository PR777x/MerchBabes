import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/supabase/server';
import { admin, isAdmin } from '@/lib/supabase/admin';
import { adminResolve } from '@/app/actions/orders';
import { usd, fmtWhen } from '@/lib/format';
import { Banner, Stamp } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import type { Order } from '@/lib/types';

export default async function Admin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/admin');
  if (!(await isAdmin(user.id))) notFound();
  const sp = await searchParams;
  const svc = admin();
  const hourAgo = new Date(Date.now() - 3600e3).toISOString();
  const [{ data: disputed }, { data: stuck }, { data: failures }, { data: recent }] = await Promise.all([
    svc.from('orders').select('*').eq('status', 'disputed').order('updated_at'),
    svc.from('orders').select('*').in('status', ['releasing', 'refunding']).lt('updated_at', hourAgo),
    svc.from('order_events').select('order_id,type,detail,created_at').in('type', ['release_failed', 'refund_failed', 'chargeback', 'late_payment_refunded']).order('created_at', { ascending: false }).limit(20),
    svc.from('orders').select('*').order('created_at', { ascending: false }).limit(30),
  ]);
  const card = (o: Order, actions: boolean) => (
    <div key={o.id} className="panel">
      <div className="row" style={{ justifyContent: 'space-between' }}><Link href={`/orders/${o.id}`} style={{ fontWeight: 600 }}>{o.title}</Link><Stamp s={o.status} /></div>
      <div className="dim" style={{ fontSize: 14 }}>Paid {usd(o.total_cents)} · hero gets {usd(o.item_cents)} · tracking {o.tracking_number ?? 'none'} · updated {fmtWhen((o as Order & { updated_at: string }).updated_at)}</div>
      {o.dispute_reason && <div className="notice" style={{ margin: 0 }}><b>Reason:</b> {o.dispute_reason}</div>}
      {actions && <div className="row">
        <form action={adminResolve.bind(null, o.id, 'refund')}><SubmitButton className="btn danger sm" pendingText="Refunding…">Refund fan in full</SubmitButton></form>
        <form action={adminResolve.bind(null, o.id, 'release')}><SubmitButton className="btn ok sm" pendingText="Paying…">Pay the hero</SubmitButton></form>
      </div>}
    </div>
  );
  return (
    <div className="wrap page">
      <h1>Admin</h1>
      <Banner sp={sp} />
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
