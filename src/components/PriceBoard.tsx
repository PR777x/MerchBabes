import { addPrice, removePrice, reportStock } from '@/app/actions/showday';
import { usd, ago } from '@/lib/format';
import { SubmitButton } from '@/components/SubmitButton';

export type Price = { id: string; user_id: string; item: string; price_cents: number; note: string; created_at: string };
export type Stock = { item: string; size: string; sold_out: boolean; created_at: string };

const SIZES = ['', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];
const key = (s: string) => s.trim().toLowerCase();

/** What's sold out right now, per item: the newest report for each item + size wins. '' means every size. */
export function soldOut(stock: Stock[]) {
  const seen = new Set<string>(), out = new Map<string, { item: string; sizes: string[] }>();
  for (const r of [...stock].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    const k = `${key(r.item)}|${r.size}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (!r.sold_out) continue;
    const e = out.get(key(r.item)) ?? { item: r.item, sizes: [] };
    e.sizes.push(r.size);
    out.set(key(r.item), e);
  }
  return out;
}

/** What's on the merch table, for how much, and what's gone. Logged by whoever is at the booth. */
export function PriceBoard({ showId, prices, stock = [], userId, canAdd, returnTo, names }: { showId: string; prices: Price[]; stock?: Stock[]; userId?: string; canAdd: boolean; returnTo: string; names: Record<string, string> }) {
  // Newest report per item first; older reports of the same item fold under it.
  const latest = new Map<string, Price[]>();
  for (const p of [...prices].sort((a, b) => b.created_at.localeCompare(a.created_at))) latest.set(key(p.item), [...(latest.get(key(p.item)) ?? []), p]);
  const gone = soldOut(stock);
  const goneOnly = [...gone.entries()].filter(([k]) => !latest.has(k));
  const sizeLabel = (s: string) => s || 'All sizes';
  const outBadges = (item: string, k: string) => {
    const g = gone.get(k);
    if (!g) return null;
    return <div className="row" style={{ gap: 6, marginTop: 4 }}>{g.sizes.map((sz) => (
      <form key={sz} action={reportStock.bind(null, showId, returnTo)} className="soldout">
        <input type="hidden" name="item" value={item} /><input type="hidden" name="size" value={sz} /><input type="hidden" name="out" value="0" />
        <span className="st cancelled">Sold out · {sizeLabel(sz)}</span>{canAdd && <button className="linkbtn" type="submit" title="Report it back in stock">Back in?</button>}
      </form>))}</div>;
  };
  const markOut = (item: string) => canAdd && <details className="mark-out"><summary className="linkbtn">Mark sold out</summary>
    <form action={reportStock.bind(null, showId, returnTo)} className="row" style={{ gap: 6, marginTop: 6 }}>
      <input type="hidden" name="item" value={item} /><input type="hidden" name="out" value="1" />
      <label className="sr-only" htmlFor={`so-${item}`}>Size</label>
      <select className="inp" id={`so-${item}`} name="size" style={{ width: 'auto' }}>{SIZES.map((sz) => <option key={sz} value={sz}>{sizeLabel(sz)}</option>)}</select>
      <SubmitButton className="btn ghost sm" pendingText="…">Sold out</SubmitButton>
    </form></details>;
  const count = latest.size + goneOnly.length;
  return (
    <section style={{ display: 'grid', gap: 10 }} id="prices">
      <h2>Merch table prices · {count}</h2>
      {count ? <div className="prices">
        {[...latest.entries()].map(([k, [p, ...older]]) => (
          <div key={p.id} className="price-row">
            <div style={{ minWidth: 0 }}><b>{p.item}</b>{p.note && <span className="dim"> · {p.note}</span>}
              <div className="faint" style={{ fontSize: 12 }}>{names[p.user_id] ?? 'A fan'} · {ago(p.created_at)}{older.length ? ` · also seen at ${older.slice(0, 2).map((o) => usd(o.price_cents)).join(', ')}` : ''}</div>
              {outBadges(p.item, k)}{markOut(p.item)}</div>
            <span className="price">{usd(p.price_cents)}</span>
            {p.user_id === userId && <form action={removePrice.bind(null, p.id, returnTo)}><button className="linkbtn" type="submit">Remove</button></form>}
          </div>))}
        {goneOnly.map(([k, g]) => (
          <div key={k} className="price-row"><div style={{ minWidth: 0 }}><b>{g.item}</b>{outBadges(g.item, k)}</div><span className="price faint">—</span></div>))}
      </div>
        : <p className="faint" style={{ margin: 0 }}>No prices logged yet. At the merch table? Add what’s there so fans can set fair prices.</p>}
      {canAdd && <form action={addPrice.bind(null, showId, returnTo)} className="price-form">
        <label className="sr-only" htmlFor="pr-item">Item</label><input className="inp" id="pr-item" name="item" maxLength={80} placeholder="Tour tee" required />
        <label className="sr-only" htmlFor="pr-price">Price</label><input className="inp" id="pr-price" name="price" inputMode="decimal" placeholder="$45" required style={{ maxWidth: 110 }} />
        <label className="sr-only" htmlFor="pr-note">Note</label><input className="inp" id="pr-note" name="note" maxLength={80} placeholder="Note (optional): VIP only" />
        <SubmitButton className="btn sm" pendingText="…">Add price</SubmitButton>
      </form>}
    </section>
  );
}
