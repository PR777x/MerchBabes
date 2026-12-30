// Prints SQL that counts the examples where the database's same_show() disagrees. Used by supabase/tests/run.sh.
import { CASES } from './same-show.cases.mjs';
const q = (s) => `'${String(s ?? '').replace(/'/g, "''")}'`;
const row = (n) => `jsonb_populate_record(null::shows, ${q(JSON.stringify({ name: n.name, lineup: n.lineup, starts_on: n.date, doors: n.time, venue: n.venue, city: n.city, address: n.address ?? '' }))}::jsonb)`;
console.log(`select count(*) from (values ${CASES.flatMap(([, a, b, want]) => [[a, b, want], [b, a, want]]).map(([a, b, want]) => `(same_show(${row(a)}, ${row(b)}), ${want})`).join(',\n')}) v(got, want) where got is distinct from want;`);
