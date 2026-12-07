import Link from 'next/link';
import { STATUS_LABEL } from '@/lib/types';

export function Stamp({ s }: { s: string }) {
  return <span className={`st ${s}`}>{STATUS_LABEL[s] ?? s}</span>;
}

/** Shows ?e= (error) and ?m= (message) banners set by server actions. */
export function Banner({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const e = typeof sp.e === 'string' ? sp.e : null, m = typeof sp.m === 'string' ? sp.m : null;
  if (!e && !m) return null;
  return <div className={`banner ${e ? 'err' : ''}`} role={e ? 'alert' : 'status'}>{e ?? m}</div>;
}

export const TIERS = [
  { min: 0, name: 'Rookie Scout', color: 'var(--zinc)', perk: 'Post wants, offer to grab, claim drops.' },
  { min: 9, name: 'Booth Runner', color: 'var(--sky)', perk: 'Your badge shows on every offer and claim.' },
  { min: 25, name: 'Pit Veteran', color: 'var(--amber)', perk: 'Fans see you as an experienced runner.' },
  { min: 50, name: 'Backstage Hero', color: 'var(--ember)', perk: 'Sorted to the top of offer lists.' },
  { min: 100, name: 'Merch Deity', color: 'var(--purple)', perk: 'The board’s most trusted. Respect.' },
];
export function tierOf(points: number) {
  const i = TIERS.reduce((best, t, k) => (points >= t.min ? k : best), 0);
  return { tier: TIERS[i], next: TIERS[i + 1] ?? null, index: i };
}
export function Rep({ points }: { points: number }) {
  const { tier } = tierOf(points);
  return <Link href="/reputation" className="rep" style={{ color: tier.color, textDecoration: 'none' }} title={`${points} reputation points`}>◆ {tier.name}</Link>;
}

/** Tier, points and a bar showing how far to the next tier. */
export function RepMeter({ hero, fan }: { hero: number; fan: number }) {
  const points = hero + fan, { tier, next } = tierOf(points);
  const pct = next ? Math.round(((points - tier.min) / (next.min - tier.min)) * 100) : 100;
  return (
    <div className="panel" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}><Rep points={points} /><span className="mono dim">{points} pts</span></div>
      <div className="meter" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={next ? `Progress to ${next.name}` : 'Top tier'}><i style={{ width: `${pct}%` }} /></div>
      <div className="mono faint">{next ? `${next.min - points} pts to ${next.name}` : 'Top tier reached'}</div>
      <div className="kv"><div><span>Hero points · +3 per delivery</span><b>{hero}</b></div><div><span>Fan points · +2 per completed buy</span><b>{fan}</b></div></div>
    </div>
  );
}

export function Avatar({ url, name, size = 40 }: { url?: string | null; name: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }} aria-hidden="true">
      {initials(name || '?')}{url && <img alt="" src={url} referrerPolicy="no-referrer" />}
    </span>
  );
}

/** A person's name that links to their public profile. */
export function Who({ id, p }: { id: string; p: { names: Record<string, string>; handles: Record<string, string> } }) {
  const name = p.names[id] ?? 'Someone', handle = p.handles[id];
  return handle ? <Link href={`/u/${handle}`} className="who">{name}</Link> : <span>{name}</span>;
}

export const initials = (s: string) => s.trim().split(/\s+/).map((x) => x[0]).join('').slice(0, 3).toUpperCase();

export const SIZES = ['None', 'XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', 'One Size', 'Custom'];

export function AddressFields({ prefix = '', d }: { prefix?: string; d?: Partial<Record<'name' | 'street1' | 'street2' | 'city' | 'state' | 'zip' | 'phone', string>> }) {
  return (
    <>
      <label className="f"><span>Full name</span><input className="inp" id={`${prefix}name`} name="name" maxLength={80} required autoComplete="name" defaultValue={d?.name} /></label>
      <label className="f"><span>Street address</span><input className="inp" id={`${prefix}street1`} name="street1" maxLength={120} required autoComplete="address-line1" defaultValue={d?.street1} /></label>
      <label className="f"><span>Apt, suite, PO box</span><input className="inp" id={`${prefix}street2`} name="street2" maxLength={120} autoComplete="address-line2" defaultValue={d?.street2} /></label>
      <div className="three">
        <label className="f"><span>City</span><input className="inp" id={`${prefix}city`} name="city" maxLength={60} required autoComplete="address-level2" defaultValue={d?.city} /></label>
        <label className="f"><span>State</span><input className="inp" id={`${prefix}state`} name="state" maxLength={2} required placeholder="PA" autoComplete="address-level1" defaultValue={d?.state} /></label>
        <label className="f"><span>ZIP</span><input className="inp" id={`${prefix}zip`} name="zip" maxLength={10} required inputMode="numeric" autoComplete="postal-code" defaultValue={d?.zip} /></label>
      </div>
      <label className="f"><span>Phone · some carriers require it</span><input className="inp" id={`${prefix}phone`} name="phone" maxLength={30} autoComplete="tel" defaultValue={d?.phone} /></label>
    </>
  );
}
