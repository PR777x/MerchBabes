import Link from 'next/link';
import { db, requireUser } from '@/lib/supabase/server';
import { isAdmin } from '@/lib/supabase/admin';
import { updateProfile, saveLook } from '@/app/actions/profile';
import { followFromForm, unfollow } from '@/app/actions/follows';
import { loadProfile } from '@/lib/profile';
import { Banner } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';
import { ImageCropper } from '@/components/ImageCropper';
import { CityList, Swatches } from '@/components/ProfileBits';
import { MeTabs } from '@/components/MeTabs';

export const metadata = { title: 'Edit profile · MerchBabes' };

export default async function EditProfile({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/me/edit');
  const sp = await searchParams;
  const s = await db();
  const [p, adminUser, follows] = await Promise.all([
    loadProfile(s, 'id', user.id),
    isAdmin(user.id),
    s.from('follows').select('artist').eq('user_id', user.id).order('artist'),
  ]);
  if (!p) return null;
  const v2 = 'about' in p; // the profile-customization database update has run
  return (
    <div className="wrap page" style={{ maxWidth: 900 }}>
      <MeTabs on="edit" admin={adminUser} />
      <div className="row" style={{ justifyContent: 'space-between' }}><h1>Edit profile</h1><Link className="btn ghost sm" href="/me">Done · view profile</Link></div>
      <Banner sp={sp} />
      <section className="panel" id="look">
        <h2>Your look</h2>
        <form action={saveLook} style={{ display: 'grid', gap: 18 }}>
          <div className="look-grid">
            <ImageCropper name="avatar" outW={512} aspect={1} round current={p.avatar_url} label="Avatar" removeName="avatar_remove" />
            {v2 && <ImageCropper name="banner" outW={1500} aspect={3} current={p.banner_url} label="Banner photo · 3:1" removeName="banner_remove" />}
          </div>
          {v2 ? <>
            <div className="f"><span className="mono dim" style={{ fontSize: 11 }}>Banner color · shows when there’s no banner photo</span><Swatches name="banner_style" value={p.banner_style ?? 'ember'} kind="banner" /></div>
            <div className="f"><span className="mono dim" style={{ fontSize: 11 }}>Accent · your avatar ring and name</span><Swatches name="accent" value={p.accent ?? 'ember'} kind="accent" /></div>
          </> : <p className="faint" style={{ margin: 0, fontSize: 13 }}>Banners and accent colors turn on after the latest database update.</p>}
          <div><SubmitButton pendingText="Saving…">Save look</SubmitButton></div>
        </form>
      </section>

      <section className="panel" id="about">
        <h2>About you</h2>
        <form action={updateProfile} style={{ display: 'grid', gap: 12 }}>
          <div className="two">
            <label className="f"><span>Display name</span><input className="inp" id="display_name" name="display_name" defaultValue={p.display_name} maxLength={60} /></label>
            <label className="f"><span>Handle</span><input className="inp" id="handle" name="handle" defaultValue={p.handle} pattern="[a-z0-9_]{3,24}" required /></label>
          </div>
          <label className="f"><span>Tagline · one line under your name</span><input className="inp" id="bio" name="bio" defaultValue={p.bio} maxLength={200} placeholder="Barricade or bust. Philly area." /></label>
          <div className="two">
            <label className="f"><span>Home metro · shown on your profile and used for show distances. A metro area is plenty.</span><input className="inp" id="home_metro" name="home_metro" list="cities" defaultValue={p.home_metro} maxLength={60} placeholder="Philadelphia, PA" /></label>
            {v2 && <label className="f"><span>Instagram handle</span><input className="inp" id="instagram" name="instagram" defaultValue={p.instagram} maxLength={40} placeholder="@yourhandle" /></label>}
          </div>
          {v2 && <label className="f"><span>About · your profile blurb</span><textarea className="inp" id="about" name="about" defaultValue={p.about} maxLength={800} rows={5} placeholder="First show, favorite venue, what you collect, the merch you’re still hunting…" /></label>}
          <div><SubmitButton className="btn ghost" pendingText="Saving…">Save profile</SubmitButton></div>
        </form>
        <CityList />
      </section>

      {!follows.error && <section className="panel" id="bands">
        <h2>Bands you follow</h2>
        <p className="dim" style={{ margin: 0 }}>They show on your profile, and new wants, drops and shows for them land in your bell.</p>
        {!!follows.data?.length && <div className="chips">{(follows.data as { artist: string }[]).map((f) => (
          <form key={f.artist} action={unfollow.bind(null, f.artist, '/me/edit#bands')} className="chip-form">
            <span>{f.artist}</span><button type="submit" aria-label={`Unfollow ${f.artist}`}>×</button>
          </form>))}</div>}
        <form action={followFromForm.bind(null, '/me/edit#bands')} className="row">
          <label className="sr-only" htmlFor="follow-artist">Artist</label>
          <input className="inp" id="follow-artist" name="artist" maxLength={80} placeholder="Add an artist, e.g. Spiritbox" style={{ flex: '1 1 220px' }} required />
          <SubmitButton className="btn ghost sm" pendingText="…">Follow</SubmitButton>
        </form>
      </section>}

    </div>
  );
}
