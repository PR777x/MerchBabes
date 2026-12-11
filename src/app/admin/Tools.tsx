import { admin } from '@/lib/supabase/admin';
import { setBanner, clearBanner, broadcast } from '@/app/actions/admin';
import { SubmitButton } from '@/components/SubmitButton';
import { Banner } from '@/components/ui';
import { fmtWhen } from '@/lib/format';

type SP = Record<string, string | string[] | undefined>;

/** Admin → Tools: banner for everyone, message everyone, downloads. */
export async function AdminTools({ sp, tabs }: { sp: SP; tabs: React.ReactNode }) {
  const svc = admin();
  const [{ data: banner }, { data: sent }] = await Promise.all([
    svc.from('site_banner').select('text,link,ends_at').eq('id', 1).maybeSingle(),
    svc.from('broadcasts').select('title,recipients,push,email,created_at').order('created_at', { ascending: false }).limit(10),
  ]);
  const live = banner?.text && (!banner.ends_at || new Date(banner.ends_at) > new Date());
  return (
    <div className="wrap page" style={{ maxWidth: 860 }}>
      <h1>Admin</h1>
      {tabs}
      <Banner sp={sp} />
      <section className="panel" id="banner">
        <h2>Banner for everyone</h2>
        <p className="dim" style={{ margin: 0 }}>A strip across the top of every page until it ends or you remove it. Each person can hide it with ×. Good for “Payments coming soon” or “Site update tonight”.</p>
        {live && <div className="notice" style={{ margin: 0 }}>Live now: “{banner!.text}”{banner!.ends_at ? ` · ends ${fmtWhen(banner!.ends_at)}` : ''}</div>}
        <form action={setBanner} className="filter-grid" style={{ padding: 0 }}>
          <label className="f" style={{ gridColumn: '1 / -1' }}><span>Message</span><input className="inp" id="bn-text" name="text" maxLength={200} defaultValue={live ? banner!.text : ''} placeholder="Tour season is here: post what you want from upcoming shows" required /></label>
          <label className="f"><span>Link (optional)</span><input className="inp" id="bn-link" name="link" maxLength={300} defaultValue={live ? banner!.link : ''} placeholder="/shows or https://…" /></label>
          <label className="f"><span>Show for</span><select className="inp" id="bn-days" name="days" defaultValue="7">{[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} day{d > 1 ? 's' : ''}</option>)}</select></label>
          <div className="row" style={{ alignSelf: 'end' }}><SubmitButton className="btn sm" pendingText="Saving…">{live ? 'Update banner' : 'Put it up'}</SubmitButton></div>
        </form>
        {live && <form action={clearBanner}><SubmitButton className="btn ghost sm" pendingText="…">Remove banner</SubmitButton></form>}
      </section>

      <section className="panel" id="broadcast">
        <h2>Message everyone</h2>
        <p className="dim" style={{ margin: 0 }}>Goes to every account’s bell (not suspended ones). Phone alerts go to people who turned them on. Email goes only to people with the morning email on, with a link to turn it off. Send yourself a test first.</p>
        <form action={broadcast.bind(null, 'test')} className="filter-grid" style={{ padding: 0 }}>
          <label className="f" style={{ gridColumn: '1 / -1' }}><span>Title</span><input className="inp" id="bc-title" name="title" maxLength={120} placeholder="New: hand-off codes for safer meetups" required /></label>
          <label className="f" style={{ gridColumn: '1 / -1' }}><span>Message</span><textarea className="inp" id="bc-body" name="body" maxLength={600} rows={3} placeholder="Every deal now has a 4-digit code…" /></label>
          <label className="f"><span>Link (optional)</span><input className="inp" id="bc-link" name="link" maxLength={300} placeholder="/rules#safety" /></label>
          <label className="f check"><input type="checkbox" name="push" defaultChecked /> <span>Phone alert</span></label>
          <label className="f check"><input type="checkbox" name="email" /> <span>Email too</span></label>
          <label className="f"><span>Type SEND to message everyone</span><input className="inp" id="bc-confirm" name="confirm" maxLength={10} autoComplete="off" placeholder="SEND" /></label>
          <div className="row" style={{ alignSelf: 'end', gridColumn: '1 / -1' }}>
            <SubmitButton className="btn ghost sm" pendingText="Sending…" formAction={broadcast.bind(null, 'test')}>Send me a test</SubmitButton>
            <SubmitButton className="btn danger sm" pendingText="Sending…" formAction={broadcast.bind(null, 'all')}>Send to everyone</SubmitButton>
          </div>
        </form>
        {!!sent?.length && <><div className="lbl">Sent before</div><div className="list">{(sent as any[]).map((b, i) => (
          <div key={i} className="li"><span>{b.title}</span><span className="mono faint">{b.recipients} · {[b.push && 'phone', b.email && 'email'].filter(Boolean).join(' + ') || 'bell'} · {fmtWhen(b.created_at)}</span></div>))}</div></>}
      </section>

      <section className="panel" id="export">
        <h2>Downloads</h2>
        <p className="dim" style={{ margin: 0 }}>Supabase backs the database up every day. These are copies to keep yourself or open in a spreadsheet. No emails, addresses or phone tokens are included.</p>
        <div className="row">
          <a className="btn ghost sm" href="/api/admin/export?kind=people">People (CSV)</a>
          <a className="btn ghost sm" href="/api/admin/export?kind=deals">Deals (CSV)</a>
          <a className="btn ghost sm" href="/api/admin/export?kind=listings">Wants and drops (CSV)</a>
          <a className="btn ghost sm" href="/api/admin/export?kind=backup">Everything (JSON)</a>
        </div>
      </section>
    </div>
  );
}
