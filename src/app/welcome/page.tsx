import { redirect } from 'next/navigation';
import { db, requireUser } from '@/lib/supabase/server';
import { saveWelcome } from '@/app/actions/listings';
import { isDefaultHandle } from '@/lib/format';
import { Banner } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { CityList } from '@/components/ProfileBits';

export const metadata = { title: 'Welcome · MerchBabes' };

export default async function Welcome({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/welcome');
  const sp = await searchParams;
  const next = typeof sp.next === 'string' && sp.next.startsWith('/') && !sp.next.startsWith('//') ? sp.next : '/';
  const { data: p } = await (await db()).from('profiles').select('handle,display_name,home_metro,bio').eq('id', user.id).single();
  if (p && !isDefaultHandle(p.handle) && !sp.e) redirect(next);
  const suggested = (p?.display_name || user.email?.split('@')[0] || '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);
  return (
    <div className="wrap page" style={{ maxWidth: 620 }}>
      <span className="mono" style={{ color: 'var(--ember)' }}>Your backstage pass</span>
      <h1>Welcome in</h1>
      <p className="dim" style={{ margin: 0 }}>Pick how people see you. Fans and heroes check names and reputation before they trade.</p>
      <Banner sp={sp} />
      <form action={saveWelcome.bind(null, next)} className="panel">
        <label className="f"><span>Handle · your profile link is merchbabes.com/u/handle</span><input className="inp" id="handle" name="handle" required pattern="[a-z0-9_]{3,24}" maxLength={24} defaultValue={suggested.length >= 3 ? suggested : ''} autoCapitalize="none" autoComplete="username" /></label>
        <label className="f"><span>Display name</span><input className="inp" id="display_name" name="display_name" required maxLength={60} defaultValue={p?.display_name ?? ''} autoComplete="name" /></label>
        <label className="f"><span>Home metro · helps heroes near your shows find you</span><input className="inp" id="home_metro" name="home_metro" list="cities" maxLength={60} placeholder="Philadelphia, PA" defaultValue={p?.home_metro ?? ''} /></label>
        <label className="f"><span>Bands you follow · comma-separated, optional. You’ll get alerts when they tour or have merch up.</span><input className="inp" id="bands" name="bands" maxLength={400} placeholder="Ghost, Spiritbox, Sleep Token" /></label>
        <label className="f"><span>Tagline · optional</span><input className="inp" id="bio" name="bio" maxLength={200} placeholder="Metal and horror. Front row at the Fillmore." defaultValue={p?.bio ?? ''} /></label>
        <div><SubmitButton pendingText="Saving…">Save and continue</SubmitButton></div>
        <CityList />
      </form>
    </div>
  );
}
