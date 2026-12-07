import Link from 'next/link';
import { bearing, geo, hm, miles, travel, type City } from '@/lib/cities';

const NICE = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];

function Radar({ home, dest, mi, city }: { home: City; dest: City; mi: number; city: string }) {
  const scale = NICE.find((n) => n >= mi * 1.15) ?? Math.ceil(mi * 1.2);
  const R = 92, c = 110, th = bearing(home, dest), r = Math.min(R, (mi / scale) * R);
  const x = c + r * Math.sin(th), y = c - r * Math.cos(th);
  const qx = c + (x - c) / 2 - (y - c) * 0.2, qy = c + (y - c) / 2 + (x - c) * 0.2;
  return (
    <svg className="radar" viewBox="0 0 220 220" role="img" aria-label={`Route from home to ${city}, about ${Math.round(mi)} miles`}>
      <circle cx={c} cy={c} r={R} fill="var(--ink)" />
      {[1 / 3, 2 / 3, 1].map((f) => (
        <g key={f}>
          <circle cx={c} cy={c} r={R * f} fill="none" stroke="var(--line)" strokeWidth="1" />
          <text x={c + 4} y={c - R * f + 10} fill="var(--faint)" fontSize="8" fontFamily="var(--font-mono), monospace">{Math.round(scale * f).toLocaleString()} mi</text>
        </g>))}
      <line x1={c - R} y1={c} x2={c + R} y2={c} stroke="var(--line)" /><line x1={c} y1={c - R} x2={c} y2={c + R} stroke="var(--line)" />
      <text x={c} y="12" textAnchor="middle" fill="var(--faint)" fontSize="9" fontFamily="var(--font-mono), monospace">N</text>
      <path d={`M${c},${c} Q${qx.toFixed(1)},${qy.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`} fill="none" stroke="var(--ember)" strokeWidth="2" strokeDasharray="5 4" />
      <circle cx={c} cy={c} r="5" fill="var(--fg)" />
      <circle cx={x} cy={y} r="10" fill="none" stroke="var(--ember)" className="pulse" />
      <circle cx={x} cy={y} r="5" fill="var(--ember)" />
      <text x={c} y={c + 17} textAnchor="middle" fill="var(--fg)" fontSize="9" fontFamily="var(--font-mono), monospace">HOME</text>
    </svg>
  );
}

/** Venue block with a Maps link and, when the viewer's home metro is known, distance and rough travel times. */
export function VenuePanel({ venue, address, city, homeMetro, signedIn }: { venue: string; address: string; city: string; homeMetro: string | null; signedIn: boolean }) {
  const q = encodeURIComponent([venue, address, city].filter(Boolean).join(', '));
  const home = geo(homeMetro), dest = geo(city);
  let body: React.ReactNode = null;
  if (!signedIn) body = null;
  else if (!dest) body = <p className="faint" style={{ margin: 0, fontSize: 13 }}>Distance isn’t available for “{city}”. It works for major US, Canadian and UK cities.</p>;
  else if (!home) body = <p className="dim" style={{ margin: 0, fontSize: 14 }}>Set your home metro on <Link href="/me/edit#about" style={{ color: 'var(--ember)' }}>My Pass</Link> to see the distance and travel times.</p>;
  else {
    const mi = miles(home, dest);
    if (mi < 3) body = <p style={{ margin: 0 }}>It’s in your home metro. No trip needed.</p>;
    else {
      const t = travel(mi);
      body = <>
        <div className="radarwrap"><Radar home={home} dest={dest} mi={mi} city={dest.n} />
          <div className="travel">
            <div><span>Straight line</span><b>{Math.round(mi).toLocaleString()} mi</b></div>
            <div><span>Drive</span><b>~{hm(t.drive)}</b><i>About {Math.round(t.road).toLocaleString()} road miles{t.road > 500 ? '; plan an overnight' : ''}</i></div>
            <div><span>Rail / transit</span><b>{t.rail ? `~${hm(t.rail)}` : '—'}</b><i>{t.rail ? 'If a commuter or regional line runs there. Check schedules.' : 'Too far for commuter rail.'}</i></div>
            <div><span>Flight</span><b>{t.fly ? `~${hm(t.fly)}` : '—'}</b><i>{t.fly ? 'Door to door, including airport time.' : 'Quicker to drive.'}</i></div>
          </div></div>
        <p className="faint" style={{ margin: 0, fontSize: 12 }}>Rough estimates from {home.n} using straight-line distance. Check a map for real routes.</p>
      </>;
    }
  }
  return (
    <section className="panel venue">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}><span className="mono faint">Venue</span><div className="display" style={{ fontSize: 32, lineHeight: 1 }}>{venue}</div><div className="dim">{[address, city].filter(Boolean).join(' · ')}</div></div>
        <a className="btn ghost sm" href={`https://www.google.com/maps/search/?api=1&query=${q}`} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
      </div>
      {body}
    </section>
  );
}
