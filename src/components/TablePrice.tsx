import { usd } from '@/lib/format';
import type { TablePrice } from '@/lib/catalog';

/**
 * The merch-table price next to what someone's asking or offering, so a markup for the run is out in the open.
 * Fans don't want a scalper board; this keeps prices honest without banning a fair fee for going.
 */
export function TablePriceNote({ tp, asking, kind }: { tp: TablePrice | null; asking: number | null; kind: 'drop' | 'want' }) {
  if (!tp) return null;
  const where = tp.scope === 'show' ? 'at this show' : 'on this tour';
  const diff = asking ? asking - tp.cents : null;
  const pct = diff && tp.cents ? Math.round((diff / tp.cents) * 100) : 0;
  return (
    <div className={`notice${pct > 50 ? ' warn' : ''}`} style={{ margin: 0 }}>
      <b>Merch table price {where}: {usd(tp.cents)}</b>
      <span className="dim"> · from {tp.reports} fan report{tp.reports === 1 ? '' : 's'}.</span>{' '}
      {diff === null ? null
        : diff <= 0 ? <span>{kind === 'drop' ? 'This drop is at or under the table price.' : 'This max is at or under the table price, so a hero may want a little more for the run.'}</span>
        : <span>{kind === 'drop' ? 'This drop is' : 'This max is'} {usd(diff)} over{pct ? ` (${pct}%)` : ''}{kind === 'drop' ? ', the hero’s fee for going and grabbing it.' : ', which covers the hero’s trip.'}{pct > 50 && kind === 'drop' ? ' That’s a big markup. Check the hero’s reviews, or post a want with your own max.' : ''}</span>}
    </div>
  );
}
