import { KINDS, type Show } from '@/lib/shows';
import { PhotoPicker } from '@/components/PhotoPicker';
import { CityList } from '@/components/ProfileBits';

/** Fields for adding or editing a show. */
export function ShowFields({ d = {}, editing = false }: { d?: Partial<Show>; editing?: boolean }) {
  return (
    <>
      <fieldset className="fs"><legend>The event</legend>
        <div className="two">
          <label className="f"><span>Type</span><select className="inp" id="kind" name="kind" defaultValue={d.kind ?? 'concert'}>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="f"><span>Event name *</span><input className="inp" id="name" name="name" maxLength={100} required placeholder="Even In Arcadia Tour" defaultValue={d.name ?? ''} /></label>
        </div>
        <label className="f"><span>Lineup, comma-separated · followers of these artists get an alert</span><input className="inp" id="lineup" name="lineup" maxLength={400} placeholder="Sleep Token, Bilmuri" defaultValue={(d.lineup ?? []).join(', ')} /></label>
        <div className="three">
          <label className="f"><span>Date *</span><input className="inp" id="starts_on" name="starts_on" type="date" required defaultValue={d.starts_on ?? ''} /></label>
          <label className="f"><span>Last day · multi-day only</span><input className="inp" id="ends_on" name="ends_on" type="date" defaultValue={d.ends_on ?? ''} /></label>
          <label className="f"><span>Doors</span><input className="inp" id="doors" name="doors" type="time" defaultValue={d.doors ?? ''} /></label>
        </div>
      </fieldset>
      <fieldset className="fs"><legend>Where</legend>
        <div className="two">
          <label className="f"><span>Venue *</span><input className="inp" id="venue" name="venue" maxLength={100} required placeholder="The Fillmore" defaultValue={d.venue ?? ''} /></label>
          <label className="f"><span>City, State *</span><input className="inp" id="city" name="city" list="cities" maxLength={60} required placeholder="Philadelphia, PA" defaultValue={d.city ?? ''} /></label>
        </div>
        <label className="f"><span>Street address</span><input className="inp" id="address" name="address" maxLength={140} placeholder="29 E Allen St" defaultValue={d.address ?? ''} /></label>
        <label className="f"><span>Notes</span><textarea className="inp" id="notes" name="notes" maxLength={600} placeholder="Merch booth opens at doors. VIP preorder pickup at the box office." defaultValue={d.notes ?? ''} /></label>
      </fieldset>
      <fieldset className="fs"><legend>Poster</legend>
        {editing && d.poster_url && <label className="row" style={{ gap: 10 }}><img src={d.poster_url} alt="Current poster" style={{ width: 96, height: 96, objectFit: 'cover' }} /><span className="row" style={{ gap: 6 }}><input type="checkbox" name="keep_poster" defaultChecked /> Keep current poster</span></label>}
        <PhotoPicker name="photos" max={1} hint={editing && d.poster_url ? 'A new poster replaces the current one.' : 'The official tour or event poster.'} />
      </fieldset>
      <CityList />
    </>
  );
}
