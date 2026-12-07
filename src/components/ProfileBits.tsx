import Link from 'next/link';
import { CITIES } from '@/lib/cities';
import { ACCENTS, BANNERS, accentColor, type FullProfile } from '@/lib/profile';
import { Avatar } from '@/components/ui';

/** Banner strip: an uploaded photo, or one of the preset gradients. */
export function ProfileBanner({ p, tall }: { p: Pick<FullProfile, 'banner_url' | 'banner_style'>; tall?: boolean }) {
  return (
    <div className={`pbanner bn-${p.banner_style && p.banner_style in BANNERS ? p.banner_style : 'ember'}${tall ? ' tall' : ''}`}>
      {p.banner_url && <img src={p.banner_url} alt="" />}
    </div>
  );
}

/** Avatar with a ring in the person's accent color. */
export function RingAvatar({ p, size }: { p: Pick<FullProfile, 'avatar_url' | 'display_name' | 'handle' | 'accent'>; size: number }) {
  return (
    <span className="ring" style={{ ['--acc' as string]: accentColor(p.accent), padding: Math.max(2, Math.round(size / 28)) }}>
      <Avatar url={p.avatar_url} name={p.display_name || p.handle} size={size} />
    </span>
  );
}

export function CityList() {
  return <datalist id="cities">{CITIES.map((c) => <option key={c.n} value={c.n} />)}</datalist>;
}

export function Swatches({ name, value, kind }: { name: string; value: string; kind: 'accent' | 'banner' }) {
  const opts = kind === 'accent' ? Object.entries(ACCENTS).map(([k, v]) => [k, v.label] as const) : Object.entries(BANNERS);
  return (
    <div className="swatches" role="radiogroup">
      {opts.map(([k, label]) => (
        <label key={k} className={`sw ${kind === 'banner' ? `bn-${k}` : ''}`} style={kind === 'accent' ? { background: ACCENTS[k].color } : undefined}>
          <input type="radio" name={name} value={k} defaultChecked={value === k} />
          <span className="sr-only">{label}</span><span className="sw-l" aria-hidden="true">{label}</span>
        </label>))}
    </div>
  );
}

export function ArtistChip({ artist }: { artist: string }) {
  return <Link className="chip-link" href={`/shop/${encodeURIComponent(artist.toLowerCase().replace(/\s+/g, '-'))}`}>{artist}</Link>;
}
