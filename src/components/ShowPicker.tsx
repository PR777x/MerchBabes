'use client';
import { useMemo, useState } from 'react';

export type PickShow = { id: string; label: string; search: string };

/**
 * Tie a want or drop to a listed show. While a show is picked, the typed-in show fields are hidden
 * and the server copies the show's name, date, venue and city instead.
 */
export function ShowPicker({ shows, defaultId, children }: { shows: PickShow[]; defaultId?: string | null; children: React.ReactNode }) {
  const [sel, setSel] = useState(defaultId && shows.some((s) => s.id === defaultId) ? defaultId : '');
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    const hits = shows.filter((s) => !k || s.search.includes(k));
    const chosen = shows.find((s) => s.id === sel);
    return chosen && !hits.includes(chosen) ? [chosen, ...hits] : hits;
  }, [q, shows, sel]);
  const chosen = shows.find((s) => s.id === sel);
  return (
    <>
      {shows.length > 0 && <div className="two">
        <label className="f"><span>Find a listed show</span><input className="inp" id="show-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Band, venue, city" /></label>
        <label className="f"><span>Show · {list.length} match{list.length === 1 ? '' : 'es'}</span>
          <select className="inp" id="show_id" name="show_id" value={sel} onChange={(e) => setSel(e.target.value)}>
            <option value="">Not listed. I’ll type it in</option>
            {list.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select></label>
      </div>}
      {chosen ? <div className="pickcard"><span className="mono faint">Tied to</span><b>{chosen.label}</b><button type="button" className="btn ghost sm" onClick={() => setSel('')}>Untie</button></div>
        : children}
    </>
  );
}
