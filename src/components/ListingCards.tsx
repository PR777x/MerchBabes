import Link from 'next/link';
import { usd, fmtDate, ago } from '@/lib/format';
import { Stamp, initials } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** "Tonight", "Tomorrow", "In 5 days" for shows in the next week, so heroes see what's urgent. */
function soon(date?: string | null) {
  if (!date) return null;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5);
  if (days < 0 || days > 7) return null;
  return <span className="soon">{days === 0 ? 'Tonight' : days === 1 ? 'Tomorrow' : `In ${days} days`}</span>;
}
export function WantCard({ w }: { w: any }) {
  return (
    <Link className="card" href={`/wants/${w.id}`}>
      <div className="ph"><span className="ini">{initials(w.artist)}</span>{w.photo_url && <img alt="" src={w.photo_url} loading="lazy" />}<Stamp s={w.status} /></div>
      <div className="bd"><div className="art">{w.artist}</div><div style={{ fontWeight: 600 }}>{w.item}</div>
        <div className="meta">{soon(w.show_date)}{[w.show_name, w.city, fmtDate(w.show_date)].filter(Boolean).join(' · ') || 'Any show'}</div>
        <div className="foot"><span className="price">{w.max_cents ? usd(w.max_cents) : 'Open'}</span><span className="mono faint">{w.size && w.size !== 'None' ? `${w.size} · ` : ''}{ago(w.created_at)}</span></div></div>
    </Link>
  );
}

export function DropCard({ d }: { d: any }) {
  return (
    <Link className="card" href={`/drops/${d.id}`}>
      <div className="ph"><span className="ini">{initials(d.artist)}</span>{d.photo_urls?.[0] && <img alt="" src={d.photo_urls[0]} loading="lazy" />}<Stamp s={d.availability} /></div>
      <div className="bd"><div className="art">{d.artist}</div><div style={{ fontWeight: 600 }}>{d.item}</div>
        <div className="meta">{soon(d.show_date)}{[d.show_name, d.city, fmtDate(d.show_date)].filter(Boolean).join(' · ') || 'Ships from the hero'}</div>
        <div className="foot"><span className="price">{usd(d.price_cents)}</span><span className="mono faint">{d.sizes?.length ? `${d.sizes.join('/')} · ` : ''}qty {d.qty} · {ago(d.created_at)}</span></div></div>
    </Link>
  );
}
