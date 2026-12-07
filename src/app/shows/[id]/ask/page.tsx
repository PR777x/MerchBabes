import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db, requireUser } from '@/lib/supabase/server';
import { askHero } from '@/app/actions/showday';
import { people } from '@/lib/people';
import { dateRange } from '@/lib/shows';
import { Banner, SIZES } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';

export const metadata = { title: 'Ask a hero · MerchBabes' };

export default async function Ask({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const heroId = typeof sp.hero === 'string' && /^[0-9a-f-]{36}$/.test(sp.hero) ? sp.hero : null;
  const user = await requireUser(`/shows/${id}/ask${heroId ? `?hero=${heroId}` : ''}`);
  if (!heroId) notFound();
  const s = await db();
  const [{ data: e }, { data: g }] = await Promise.all([
    s.from('shows').select('id,name,lineup,starts_on,ends_on,venue,city,status').eq('id', id).maybeSingle(),
    s.from('show_going').select('can_grab').eq('show_id', id).eq('user_id', heroId).maybeSingle(),
  ]);
  if (!e || e.status !== 'listed') notFound();
  const { names } = await people([heroId]);
  const ok = !!g?.can_grab && heroId !== user.id;
  return (
    <div className="wrap page" style={{ maxWidth: 640 }}>
      <Link className="mono faint" href={`/shows/${id}`} style={{ textDecoration: 'none' }}>← {e.name}</Link>
      <h1>Ask {names[heroId] ?? 'a hero'}</h1>
      <p className="dim" style={{ margin: 0 }}>{e.name} · {e.venue}, {e.city} · {dateRange(e)}. They get an alert and can say yes or no. A yes turns your ask into a want they offer on.</p>
      <Banner sp={sp} />
      {!ok ? <div className="notice">{heroId === user.id ? 'That’s you.' : 'They’re not taking asks for this show right now.'} <Link href={`/wants/new?show_id=${id}`} style={{ color: 'var(--ember)' }}>Post a want instead →</Link></div>
        : <form action={askHero.bind(null, id, heroId)} className="panel">
            <label className="f"><span>What should they grab? *</span><input className="inp" id="item" name="item" required maxLength={120} placeholder={`${e.lineup?.[0] ?? 'Tour'} tee, the black one with the dates`} /></label>
            <div className="two">
              <label className="f"><span>Size</span><select className="inp" id="size" name="size" defaultValue="None">{SIZES.map((x) => <option key={x}>{x}</option>)}</select></label>
              <label className="f"><span>Most you’ll pay, $</span><input className="inp" id="max" name="max" inputMode="decimal" placeholder="60" /></label>
            </div>
            <label className="f"><span>Note</span><textarea className="inp" id="note" name="note" maxLength={400} placeholder="Second choice if it’s gone: the hoodie. I can meet you after the show." /></label>
            <div><SubmitButton pendingText="Sending…">Send the ask</SubmitButton></div>
          </form>}
    </div>
  );
}
