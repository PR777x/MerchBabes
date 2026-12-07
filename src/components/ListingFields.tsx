import { SIZES } from '@/components/ui';
import { PhotoPicker } from '@/components/PhotoPicker';
import { ShowPicker, type PickShow } from '@/components/ShowPicker';

type Want = Partial<{ show_id: string | null; artist: string; item: string; size: string; max_cents: number | null; show_name: string; show_date: string | null; venue: string; city: string; notes: string; photo_url: string | null }>;
type Drop = Partial<{ show_id: string | null; availability: string; artist: string; item: string; price_cents: number; qty: number; accept_offers: boolean; sizes: string[]; show_name: string; show_date: string | null; venue: string; city: string; notes: string; photo_urls: string[] }>;

const dollars = (c?: number | null) => (c ? String(c / 100) : '');

function ShowFields({ d }: { d: { show_name?: string; show_date?: string | null; venue?: string; city?: string } }) {
  return (
    <>
      <div className="two">
        <label className="f"><span>Show or tour</span><input className="inp" id="show" name="show" maxLength={100} defaultValue={d.show_name ?? ''} /></label>
        <label className="f"><span>Date</span><input className="inp" id="date" name="date" type="date" defaultValue={d.show_date ?? ''} /></label>
      </div>
      <div className="two">
        <label className="f"><span>Venue</span><input className="inp" id="venue" name="venue" maxLength={100} defaultValue={d.venue ?? ''} /></label>
        <label className="f"><span>City, State</span><input className="inp" id="city" name="city" maxLength={60} placeholder="Philadelphia, PA" defaultValue={d.city ?? ''} /></label>
      </div>
    </>
  );
}

function KeepPhotos({ urls }: { urls: string[] }) {
  if (!urls.length) return null;
  return (
    <div className="f"><span className="mono dim" style={{ fontSize: 11 }}>Current photos · untick to remove</span>
      <div className="thumbs">{urls.map((u, i) => (
        <figure key={u}><img src={u} alt={`Current photo ${i + 1}`} /><figcaption><label className="row" style={{ gap: 6 }}><input type="checkbox" name="keep" value={u} defaultChecked /> Keep</label></figcaption></figure>))}</div>
    </div>
  );
}

export function WantFields({ d = {}, editing = false, shows = [] }: { d?: Want; editing?: boolean; shows?: PickShow[] }) {
  return (
    <>
      <fieldset className="fs"><legend>The merch</legend>
        <div className="two">
          <label className="f"><span>Artist *</span><input className="inp" id="artist" name="artist" maxLength={80} required placeholder="Sleep Token" defaultValue={d.artist ?? ''} /></label>
          <label className="f"><span>Item *</span><input className="inp" id="item" name="item" maxLength={120} required placeholder="Tour poster, numbered" defaultValue={d.item ?? ''} /></label>
        </div>
        <div className="two">
          <label className="f"><span>Size</span><select className="inp" id="size" name="size" defaultValue={d.size ?? 'None'}>{SIZES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label className="f"><span>Max you’ll pay the hero, $</span><input className="inp" id="max" name="max" inputMode="decimal" placeholder="85" defaultValue={dollars(d.max_cents)} /></label>
        </div>
      </fieldset>
      <fieldset className="fs"><legend>The show</legend>
        <ShowPicker shows={shows} defaultId={d.show_id}><ShowFields d={d} /></ShowPicker>
        <label className="f"><span>Booth and sizing notes</span><textarea className="inp" id="notes" name="notes" maxLength={600} defaultValue={d.notes ?? ''} placeholder="Black version only. If XL is gone, L works." /></label>
      </fieldset>
      <fieldset className="fs"><legend>Reference photo</legend>
        {editing && d.photo_url && <KeepPhotos urls={[d.photo_url]} />}
        <PhotoPicker name="photos" max={1} hint={editing && d.photo_url ? 'Adding a photo replaces the current one.' : 'A screenshot of the merch post works great.'} />
      </fieldset>
    </>
  );
}

export function DropFields({ d = {}, editing = false, shows = [] }: { d?: Drop; editing?: boolean; shows?: PickShow[] }) {
  const sizes = d.sizes ?? [];
  return (
    <>
      <fieldset className="fs"><legend>What you’ve got</legend>
        <label className="f"><span>Availability</span><select className="inp" id="availability" name="availability" defaultValue={d.availability ?? 'planned'}><option value="planned">Grabbing at an upcoming show</option><option value="in_hand">Already in hand</option></select></label>
        <div className="two">
          <label className="f"><span>Artist *</span><input className="inp" id="artist" name="artist" maxLength={80} required defaultValue={d.artist ?? ''} /></label>
          <label className="f"><span>Item *</span><input className="inp" id="item" name="item" maxLength={120} required defaultValue={d.item ?? ''} /></label>
        </div>
        <div className="three">
          <label className="f"><span>Price each, $ *</span><input className="inp" id="price" name="price" inputMode="decimal" required defaultValue={dollars(d.price_cents)} /></label>
          <label className="f"><span>How many *</span><input className="inp" id="qty" name="qty" type="number" min={1} max={50} defaultValue={d.qty ?? 1} /></label>
          <label className="f"><span>Offers</span><span className="row" style={{ minHeight: 44 }}><input type="checkbox" id="accept_offers" name="accept_offers" defaultChecked={d.accept_offers ?? true} /> Accept lower offers</span></label>
        </div>
        <div className="f"><span className="mono dim" style={{ fontSize: 11 }}>Sizes · leave blank for one size</span>
          <div className="checks">{SIZES.filter((z) => !['None', 'Custom', 'One Size'].includes(z)).map((z) => <label key={z}><input type="checkbox" name="sizes" value={z} defaultChecked={sizes.includes(z)} />{z}</label>)}</div></div>
      </fieldset>
      <fieldset className="fs"><legend>The show</legend>
        <ShowPicker shows={shows} defaultId={d.show_id}><ShowFields d={d} /></ShowPicker>
        <label className="f"><span>Proof and notes</span><textarea className="inp" id="notes" name="notes" maxLength={600} defaultValue={d.notes ?? ''} placeholder="GA early entry. Ships within 3 days of the show." /></label>
      </fieldset>
      <fieldset className="fs"><legend>Photos · up to 3</legend>
        {editing && <KeepPhotos urls={d.photo_urls ?? []} />}
        <PhotoPicker name="photos" max={3} hint="The item itself if it’s in hand, or the official merch post if you’re grabbing it. First photo is the cover." />
      </fieldset>
    </>
  );
}
