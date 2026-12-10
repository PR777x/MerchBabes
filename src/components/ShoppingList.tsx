'use client';
import { useEffect, useState } from 'react';

export type ListItem = { key: string; label: string; size: string; qty: number; cents: number; who: string[] };

const usd = (c: number) => `$${(c / 100).toFixed(2).replace(/\.00$/, '')}`;

/** Show-night shopping list: every agreed deal for tonight merged by item and size. Ticks stay on this phone. */
export function ShoppingList({ items, storeKey }: { items: ListItem[]; storeKey: string }) {
  const [got, setGot] = useState<Record<string, boolean>>({});
  useEffect(() => { try { setGot(JSON.parse(localStorage.getItem(storeKey) || '{}')); } catch { /* private mode */ } }, [storeKey]);
  const toggle = (k: string) => setGot((g) => { const n = { ...g, [k]: !g[k] }; try { localStorage.setItem(storeKey, JSON.stringify(n)); } catch { /* ignore */ } return n; });
  const total = items.reduce((a, i) => a + i.cents, 0), left = items.filter((i) => !got[i.key]);
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="shop-list">{items.map((i) => (
        <label key={i.key} className={`shop-item${got[i.key] ? ' got' : ''}`}>
          <input type="checkbox" checked={!!got[i.key]} onChange={() => toggle(i.key)} />
          <span className="shop-qty">{i.qty}×</span>
          <span style={{ minWidth: 0 }}><b>{i.label}</b>{i.size && <span className="shop-size">{i.size}</span>}<span className="faint" style={{ display: 'block', fontSize: 12 }}>for {i.who.join(', ')}</span></span>
          <span className="shop-cents">{usd(i.cents)}</span>
        </label>))}</div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="mono faint">{left.length ? `${left.reduce((a, i) => a + i.qty, 0)} left to grab` : 'Got everything'}</span>
        <span className="mono">Fans pay you {usd(total)} total</span>
      </div>
    </div>
  );
}
