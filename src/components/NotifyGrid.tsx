'use client';
import { useState } from 'react';
import { CATS, type Cat, type Pref } from '@/lib/prefs';

/** Phone / Email / Off checkboxes per category. Ticking Off clears the other two; ticking either clears Off. */
export function NotifyGrid({ initial }: { initial: Record<Cat, Pref> }) {
  const [v, setV] = useState(initial);
  const set = (k: Cat, field: keyof Pref, on: boolean) => setV((s) => {
    const cur = { ...s[k], [field]: on };
    if (field === 'off' && on) { cur.p = false; cur.e = false; }
    if (field !== 'off' && on) cur.off = false;
    if (!cur.p && !cur.e && !CATS.find((c) => c.key === k)?.locked) cur.off = true;
    return { ...s, [k]: cur };
  });
  return (
    <div className="ngrid" role="table" aria-label="Notification choices">
      <div className="ngrid-row ngrid-head" role="row"><span role="columnheader">What</span><span role="columnheader">Phone</span><span role="columnheader">Email</span><span role="columnheader">Off</span></div>
      {CATS.map((c) => (
        <div key={c.key} className={`ngrid-row${v[c.key].off ? ' is-off' : ''}`} role="row">
          <span role="cell" style={{ minWidth: 0 }}><b>{c.label}</b><span className="faint">{c.hint}{c.instant ? '' : ' · email comes in one morning roundup'}{c.locked ? ' · always in your bell' : ''}</span></span>
          {(['p', 'e', 'off'] as const).map((f) => (
            <label key={f} role="cell" className="ngrid-box">
              <span className="sr-only">{c.label}: {f === 'p' ? 'phone alert' : f === 'e' ? 'email' : 'off'}</span>
              <input type="checkbox" name={`${c.key}:${f}`} checked={v[c.key][f]} disabled={f === 'off' && !!c.locked} onChange={(e) => set(c.key, f, e.target.checked)} />
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}
