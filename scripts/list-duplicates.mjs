// Lists upcoming shows that have more than one page on merchbabes.com. Read-only: it changes nothing.
// Run it from the Actions tab → "List duplicate shows" → Run workflow. Needs MB_IMPORT_TOKEN, like the daily import.
const TOKEN = process.env.MB_IMPORT_TOKEN, SITE = (process.env.SITE_URL || 'https://merchbabes.com').replace(/\/$/, '');
if (!TOKEN) { console.error('Set MB_IMPORT_TOKEN.'); process.exit(1); }
const res = await fetch(`${SITE}/api/import/duplicates`, { headers: { Authorization: `Bearer ${TOKEN}` } });
if (!res.ok) { console.error(`${res.status}: ${(await res.text()).slice(0, 300)}`); process.exit(1); }
const { checked, groups, separate } = await res.json();
const line = (tag, r, n) => console.log([tag, n, r.date, r.time || '--:--', r.name, r.venue, r.city, r.id, ...(r.wants === undefined ? [r.resale ? 'resale' : '', r.activity] : [r.listed_by, `${r.wants} wants`, `${r.drops} drops`, `${r.going} going`, r.url ?? ''])].join('\t'));
console.log(`SUMMARY\t${checked} upcoming pages checked\t${groups.length} shows with copies\t${groups.reduce((n, g) => n + g.length - 1, 0)} extra pages\t${separate.length} look-alikes left alone (different start times)`);
groups.forEach((g, n) => g.forEach((r, i) => line(i ? 'COPY' : 'KEEP', r, n + 1)));
separate.forEach((g, n) => g.forEach((r) => line('SEPARATE', r, n + 1)));
