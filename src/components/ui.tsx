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

const TIERS = [
  { min: 0, name: 'Rookie Scout', color: 'var(--zinc)' },
  { min: 9, name: 'Booth Runner', color: 'var(--sky)' },
  { min: 25, name: 'Pit Veteran', color: 'var(--amber)' },
  { min: 50, name: 'Backstage Hero', color: 'var(--ember)' },
  { min: 100, name: 'Merch Deity', color: 'var(--purple)' },
];
export function Rep({ points }: { points: number }) {
  const t = [...TIERS].reverse().find((x) => points >= x.min) ?? TIERS[0];
  return <span className="rep" style={{ color: t.color }} title={`${points} reputation points`}>◆ {t.name}</span>;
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
