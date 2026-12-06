import { requireUser } from '@/lib/supabase/server';
import { postWant } from '@/app/actions/listings';
import { Banner, SIZES } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';

export default async function NewWant({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser('/wants/new');
  const sp = await searchParams;
  return (
    <div className="wrap page" style={{ maxWidth: 820 }}>
      <h1>Post a want</h1>
      <Banner sp={sp} />
      <form action={postWant} style={{ display: 'grid', gap: 18 }}>
        <fieldset className="fs"><legend>The merch</legend>
          <div className="two">
            <label className="f"><span>Artist *</span><input className="inp" id="artist" name="artist" maxLength={80} required placeholder="Sleep Token" /></label>
            <label className="f"><span>Item *</span><input className="inp" id="item" name="item" maxLength={120} required placeholder="Tour poster, numbered" /></label>
          </div>
          <div className="two">
            <label className="f"><span>Size</span><select className="inp" id="size" name="size">{SIZES.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="f"><span>Max you’ll pay the hero, $</span><input className="inp" id="max" name="max" inputMode="decimal" placeholder="85" /></label>
          </div>
        </fieldset>
        <fieldset className="fs"><legend>The show</legend>
          <div className="two">
            <label className="f"><span>Show or tour</span><input className="inp" id="show" name="show" maxLength={100} /></label>
            <label className="f"><span>Date</span><input className="inp" id="date" name="date" type="date" /></label>
          </div>
          <div className="two">
            <label className="f"><span>Venue</span><input className="inp" id="venue" name="venue" maxLength={100} /></label>
            <label className="f"><span>City, State</span><input className="inp" id="city" name="city" maxLength={60} placeholder="Philadelphia, PA" /></label>
          </div>
          <label className="f"><span>Booth and sizing notes</span><textarea className="inp" id="notes" name="notes" maxLength={600} /></label>
          <label className="f"><span>Reference photo · JPG, PNG or WebP, under 5 MB</span><input className="inp" id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" /></label>
        </fieldset>
        <div className="notice">At checkout you’ll pay the hero’s price plus <b>shipping</b> and a <b>trust fee</b>. The money is held until you confirm the item arrived.</div>
        <div><SubmitButton pendingText="Posting…">Post to the board</SubmitButton></div>
      </form>
    </div>
  );
}
