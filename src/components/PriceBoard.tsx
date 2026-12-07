import { addPrice, removePrice } from '@/app/actions/showday';
import { usd, ago } from '@/lib/format';
import { SubmitButton } from '@/components/SubmitButton';

export type Price = { id: string; user_id: string; item: string; price_cents: number; note: string; created_at: string };

/** What's on the merch table and for how much, logged by whoever is at the booth. */
export function PriceBoard({ showId, prices, userId, canAdd, returnTo, names }: { showId: string; prices: Price[]; userId?: string; canAdd: boolean; returnTo: string; names: Record<string, string> }) {
  // Newest report per item first; older reports of the same item fold under it.
  const latest = new Map<string, Price[]>();
  for (const p of [...prices].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    const k = p.item.trim().toLowerCase();
    latest.set(k, [...(latest.get(k) ?? []), p]);
  }
  return (
    <section style={{ display: 'grid', gap: 10 }} id="prices">
      <h2>Merch table prices · {latest.size}</h2>
      {latest.size ? <div className="prices">{[...latest.values()].map(([p, ...older]) => (
        <div key={p.id} className="price-row">
          <div style={{ minWidth: 0 }}><b>{p.item}</b>{p.note && <span className="dim"> · {p.note}</span>}
            <div className="faint" style={{ fontSize: 12 }}>{names[p.user_id] ?? 'A fan'} · {ago(p.created_at)}{older.length ? ` · also seen at ${older.slice(0, 2).map((o) => usd(o.price_cents)).join(', ')}` : ''}</div></div>
          <span className="price">{usd(p.price_cents)}</span>
          {p.user_id === userId && <form action={removePrice.bind(null, p.id, returnTo)}><button className="linkbtn" type="submit">Remove</button></form>}
        </div>))}</div>
        : <p className="faint" style={{ margin: 0 }}>No prices logged yet. At the merch table? Add what’s there so fans can set fair prices.</p>}
      {canAdd && <form action={addPrice.bind(null, showId, returnTo)} className="price-form">
        <label className="sr-only" htmlFor="pr-item">Item</label><input className="inp" id="pr-item" name="item" maxLength={80} placeholder="Tour tee" required />
        <label className="sr-only" htmlFor="pr-price">Price</label><input className="inp" id="pr-price" name="price" inputMode="decimal" placeholder="$45" required style={{ maxWidth: 110 }} />
        <label className="sr-only" htmlFor="pr-note">Note</label><input className="inp" id="pr-note" name="note" maxLength={80} placeholder="Note (optional): sold out in L" />
        <SubmitButton className="btn sm" pendingText="…">Add price</SubmitButton>
      </form>}
    </section>
  );
}
