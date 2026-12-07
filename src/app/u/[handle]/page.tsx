import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db, currentUser } from '@/lib/supabase/server';
import { usd, fmtDate, ago } from '@/lib/format';
import { Avatar, Banner, RepMeter, Stamp } from '@/components/ui';
import { ReportForm } from '@/components/ReportForm';

type Props = { params: Promise<{ handle: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

async function load(handle: string) {
  const s = await db();
  const { data: p } = await s.from('profiles').select('id,handle,display_name,avatar_url,bio,home_metro,created_at').eq('handle', handle.toLowerCase()).maybeSingle();
  return { s, p };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const { p } = await load(handle);
  if (!p) return { title: 'Not found · MerchBabes' };
  const name = p.display_name || `@${p.handle}`;
  return { title: `${name} (@${p.handle}) · MerchBabes`, description: p.bio || `${name}’s wants, drops and reputation on MerchBabes.` };
}

export default async function ProfilePage({ params, searchParams }: Props) {
  const [{ handle }, sp, user] = await Promise.all([params, searchParams, currentUser()]);
  const { s, p } = await load(handle);
  if (!p) notFound();
  const [{ data: r }, { data: wants }, { data: drops }, { count: fulfilled }] = await Promise.all([
    s.from('reputation').select('hero_points,fan_points').eq('id', p.id).maybeSingle(),
    s.from('wants').select('id,artist,item,max_cents,show_name,city,show_date,status,created_at').eq('owner_id', p.id).in('status', ['open', 'claimed']).order('created_at', { ascending: false }).limit(12),
    s.from('drops').select('id,artist,item,price_cents,qty,availability,show_name,city,show_date,created_at').eq('hero_id', p.id).eq('status', 'available').order('created_at', { ascending: false }).limit(12),
    s.from('wants').select('id', { count: 'exact', head: true }).eq('owner_id', p.id).eq('status', 'fulfilled'),
  ]);
  const name = p.display_name || `@${p.handle}`;
  const me = user?.id === p.id;
  return (
    <div className="wrap page" style={{ maxWidth: 960 }}>
      <Banner sp={sp} />
      <div className="profile-head">
        <Avatar url={p.avatar_url} name={name} size={84} />
        <div style={{ minWidth: 0, display: 'grid', gap: 6 }}>
          <span className="mono faint">Backstage pass · member since {new Date(p.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</span>
          <h1 style={{ fontSize: 'clamp(38px,7vw,72px)', overflowWrap: 'anywhere' }}>{name}</h1>
          <div className="row dim"><span className="mono">@{p.handle}</span>{p.home_metro && <span>· {p.home_metro}</span>}{!!fulfilled && <span>· {fulfilled} want{fulfilled === 1 ? '' : 's'} fulfilled</span>}</div>
        </div>
      </div>
      {p.bio && <p className="dim" style={{ margin: 0, maxWidth: '65ch' }}>{p.bio}</p>}
      {me && <div className="row"><Link className="btn ghost sm" href="/me">Edit profile</Link></div>}
      <RepMeter hero={r?.hero_points ?? 0} fan={r?.fan_points ?? 0} />

      <h2>Open wants · {wants?.length ?? 0}</h2>
      {wants?.length ? <div className="list">{wants.map((w: any) => (
        <Link key={w.id} className="li" href={`/wants/${w.id}`}><div><div className="t">{w.artist}</div><div className="s">{w.item} · {w.max_cents ? usd(w.max_cents) : 'Open bounty'}{w.city ? ` · ${w.city}` : ''}{w.show_date ? ` · ${fmtDate(w.show_date)}` : ''} · {ago(w.created_at)}</div></div><Stamp s={w.status} /></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>No open wants.</p>}

      <h2>Hero drops · {drops?.length ?? 0}</h2>
      {drops?.length ? <div className="list">{drops.map((d: any) => (
        <Link key={d.id} className="li" href={`/drops/${d.id}`}><div><div className="t">{d.artist}</div><div className="s">{d.item} · {usd(d.price_cents)} · qty {d.qty}{d.city ? ` · ${d.city}` : ''} · {ago(d.created_at)}</div></div><Stamp s={d.availability} /></Link>))}</div>
        : <p className="dim" style={{ margin: 0 }}>No drops available.</p>}

      {user && !me && <ReportForm kind="user" id={p.id} returnTo={`/u/${p.handle}`} />}
    </div>
  );
}
