import Link from 'next/link';
import { requireUser, db } from '@/lib/supabase/server';
import { postDrop } from '@/app/actions/listings';
import { Banner, SIZES } from '@/components/ui';
import { SubmitButton } from '@/components/SubmitButton';

export default async function NewDrop({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser('/drops/new');
  const sp = await searchParams;
  const { data: me } = await (await db()).from('profiles').select('payouts_ready').eq('id', user.id).single();
  return (
    <div className="wrap page" style={{ maxWidth: 820 }}>
      <h1>Post a hero drop</h1>
      <Banner sp={sp} />
      {!me?.payouts_ready && <div className="notice"><b>Set up payouts first.</b> Drops pay out to your Stripe account. <Link href="/me" style={{ color: 'var(--ember)' }}>Set up payouts →</Link></div>}
      <form action={postDrop} style={{ display: 'grid', gap: 18 }}>
        <fieldset className="fs"><legend>What you’ve got</legend>
          <label className="f"><span>Availability</span><select className="inp" id="availability" name="availability"><option value="planned">Grabbing at an upcoming show</option><option value="in_hand">Already in hand</option></select></label>
          <div className="two">
            <label className="f"><span>Artist *</span><input className="inp" id="artist" name="artist" maxLength={80} required /></label>
            <label className="f"><span>Item *</span><input className="inp" id="item" name="item" maxLength={120} required /></label>
          </div>
          <div className="three">
            <label className="f"><span>Price each, $ *</span><input className="inp" id="price" name="price" inputMode="decimal" required /></label>
            <label className="f"><span>How many *</span><input className="inp" id="qty" name="qty" type="number" min={1} max={50} defaultValue={1} /></label>
            <label className="f"><span>Offers</span><span className="row" style={{ minHeight: 44 }}><input type="checkbox" id="accept_offers" name="accept_offers" defaultChecked /> Accept lower offers</span></label>
          </div>
          <div className="f"><span className="mono dim" style={{ fontSize: 10 }}>Sizes · leave blank for one size</span>
            <div className="checks">{SIZES.filter((z) => !['None', 'Custom', 'One Size'].includes(z)).map((z) => <label key={z}><input type="checkbox" name="sizes" value={z} />{z}</label>)}</div></div>
        </fieldset>
        <fieldset className="fs"><legend>The show</legend>
          <div className="two">
            <label className="f"><span>Show or tour</span><input className="inp" id="show" name="show" maxLength={100} /></label>
            <label className="f"><span>Date</span><input className="inp" id="date" name="date" type="date" /></label>
          </div>
          <div className="two">
            <label className="f"><span>Venue</span><input className="inp" id="venue" name="venue" maxLength={100} /></label>
            <label className="f"><span>City, State</span><input className="inp" id="city" name="city" maxLength={60} /></label>
          </div>
          <label className="f"><span>Proof and notes</span><textarea className="inp" id="notes" name="notes" maxLength={600} placeholder="GA early entry. Ships within 3 days of the show." /></label>
          <label className="f"><span>Photos · up to 3, under 5 MB each</span><input className="inp" id="photos" name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp" /></label>
        </fieldset>
        <div><SubmitButton pendingText="Posting…">Post drop</SubmitButton></div>
      </form>
    </div>
  );
}
