import Link from 'next/link';
import { db, requireUser } from '@/lib/supabase/server';
import { usd, ago } from '@/lib/format';
import { Banner, Stamp } from '@/components/ui';
import type { Order } from '@/lib/types';

export default async function Orders({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/orders');
  const sp = await searchParams;
  const s = await db();
  const { data } = await s.from('orders').select('*').or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`).order('created_at', { ascending: false }).limit(100);
  const all = (data ?? []) as Order[];
  const buying = all.filter((o) => o.buyer_id === user.id), selling = all.filter((o) => o.seller_id === user.id);
  const needs = (o: Order) => o.buyer_id === user.id
    ? (o.status === 'awaiting_payment' ? 'Pay to start' : o.status === 'awaiting_handoff' ? 'Arrange payment and handoff' : ['label_created', 'shipped', 'delivered', 'handed_off'].includes(o.status) ? 'Confirm when it arrives' : '')
    : (o.status === 'paid' ? 'Buy label and ship' : o.status === 'awaiting_handoff' ? 'Arrange the handoff' : '');
  const list = (rows: Order[], empty: string) => rows.length ? (
    <div className="list">{rows.map((o) => (
      <Link key={o.id} className="li" href={`/orders/${o.id}`}>
        <div><div className="t">{o.title}</div><div className="s">{usd(o.buyer_id === user.id && o.mode !== 'direct' ? o.total_cents : o.item_cents)} · {ago(o.created_at)}{o.mode === 'direct' ? ' · direct' : ''}{needs(o) ? <> · <b style={{ color: 'var(--ember)' }}>{needs(o)}</b></> : null}</div></div>
        <Stamp s={o.status} />
      </Link>))}</div>
  ) : <p className="dim" style={{ margin: 0 }}>{empty}</p>;
  return (
    <div className="wrap page">
      <h1>Your deals</h1>
      <Banner sp={sp} />
      <h2>Buying</h2>{list(buying, 'Nothing yet. Accept a hero’s offer or get a drop claim accepted to start a deal.')}
      <h2>Selling</h2>{list(selling, 'Nothing yet. Offer to grab a want, or post a hero drop.')}
    </div>
  );
}
