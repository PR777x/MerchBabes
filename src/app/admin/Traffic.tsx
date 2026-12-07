import { admin } from '@/lib/supabase/admin';

const DAYS = 14;
const dayList = () => Array.from({ length: DAYS }, (_, i) => new Date(Date.now() - (DAYS - 1 - i) * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }));
const label = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' });

function Bars({ rows }: { rows: { k: string; v: number; note?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return <div className="bars">{rows.map((r) => (
    <div key={r.k} className="b"><span className="faint">{r.k}</span><i style={{ width: `${(r.v / max) * 100}%` }} /><span>{r.v}{r.note ?? ''}</span></div>))}</div>;
}

/** Admin → Traffic: our own counter (no third-party analytics), plus sign-ups and posts per day. */
export async function AdminTraffic({ tabs }: { tabs: React.ReactNode }) {
  const svc = admin();
  const days = dayList(), from = days[0];
  const since = new Date(`${from}T00:00:00-05:00`).toISOString();
  const [tr, vis, prof, wants, drops] = await Promise.all([
    svc.from('traffic').select('day,path,views').gte('day', from).limit(5000),
    svc.from('traffic_visitors').select('day,signed_in').gte('day', from).limit(50000),
    svc.from('profiles').select('created_at').gte('created_at', since).limit(5000),
    svc.from('wants').select('created_at').gte('created_at', since).limit(5000),
    svc.from('drops').select('created_at').gte('created_at', since).limit(5000),
  ]);
  if (tr.error && /traffic/.test(tr.error.message)) return <div className="wrap page" style={{ maxWidth: 860 }}><h1 style={{ fontSize: 40 }}>Admin</h1>{tabs}<div className="notice">Traffic needs SQL 0012. Paste it in Supabase → SQL Editor, then reload.</div></div>;
  const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const tally = (rows: { created_at: string }[] | null) => { const m = new Map<string, number>(); for (const r of rows ?? []) m.set(dayOf(r.created_at), (m.get(dayOf(r.created_at)) ?? 0) + 1); return m; };
  const views = new Map<string, number>(), pages = new Map<string, number>();
  for (const r of (tr.data ?? []) as { day: string; path: string; views: number }[]) { views.set(r.day, (views.get(r.day) ?? 0) + r.views); pages.set(r.path, (pages.get(r.path) ?? 0) + r.views); }
  const people = new Map<string, number>(), members = new Map<string, number>();
  for (const r of (vis.data ?? []) as { day: string; signed_in: boolean }[]) { people.set(r.day, (people.get(r.day) ?? 0) + 1); if (r.signed_in) members.set(r.day, (members.get(r.day) ?? 0) + 1); }
  const signups = tally(prof.data as any), w = tally(wants.data as any), d = tally(drops.data as any);
  const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
  const t = days[days.length - 1];
  const top = [...pages.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);

  return (
    <div className="wrap page" style={{ maxWidth: 860 }}>
      <h1 style={{ fontSize: 40 }}>Admin</h1>
      {tabs}
      <div className="stats">
        {[['Visitors today', people.get(t) ?? 0], ['Views today', views.get(t) ?? 0], [`Visitors · ${DAYS}d`, sum(people)], [`Sign-ups · ${DAYS}d`, sum(signups)], [`Wants · ${DAYS}d`, sum(w)], [`Drops · ${DAYS}d`, sum(d)]].map(([k, v]) => (
          <div key={k as string} className="stat"><b>{v}</b><span>{k}</span></div>))}
      </div>
      <p className="faint" style={{ margin: 0, fontSize: 13 }}>Our own counter: page groups and a daily-scrambled browser ID. No IPs, cookies or outside trackers. A visitor is one browser per day, so a week’s total counts repeat visitors once per day. Days are Eastern time.</p>
      <section className="panel"><h2>Visitors per day</h2><Bars rows={days.map((k) => ({ k: label(k), v: people.get(k) ?? 0, note: members.get(k) ? ` · ${members.get(k)} in` : '' }))} /></section>
      <section className="panel"><h2>Page views per day</h2><Bars rows={days.map((k) => ({ k: label(k), v: views.get(k) ?? 0 }))} /></section>
      <section className="panel"><h2>Top pages · {DAYS} days</h2>{top.length ? <Bars rows={top.map(([k, v]) => ({ k, v }))} /> : <p className="dim" style={{ margin: 0 }}>No views counted yet.</p>}</section>
      <section className="panel"><h2>Sign-ups, wants and drops per day</h2>
        <div className="bars">{days.map((k) => <div key={k} className="b"><span className="faint">{label(k)}</span><span className="dim">{signups.get(k) ?? 0} joined · {w.get(k) ?? 0} wants · {d.get(k) ?? 0} drops</span><span /></div>)}</div>
      </section>
    </div>
  );
}
