// Daily tour-date import. GitHub Actions runs this each morning (.github/workflows/import-shows.yml).
// It reads Ticketmaster, then hands the results to merchbabes.com, which checks the import code and saves them.
//   TICKETMASTER_API_KEY  Ticketmaster Discovery API consumer key
//   MB_IMPORT_TOKEN       the code printed when the 0007 database update ran
//   STATES (optional)     state codes to sweep for all concerts, default PA,NJ,NY,DE,MD,DC
//   DAYS (optional)       how far ahead to sweep, default 180
import { parseEvent, parseArtist, isCon, norm, windows, tmTime, batchesByDate } from './catalog.mjs';

const KEY = process.env.TICKETMASTER_API_KEY, TOKEN = process.env.MB_IMPORT_TOKEN;
const SITE = (process.env.SITE_URL || 'https://merchbabes.com').replace(/\/$/, '');
const STATES = (process.env.STATES || 'PA,NJ,NY,DE,MD,DC').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
const DAYS = Math.min(365, parseInt(process.env.DAYS || '180', 10));
const CON_WORDS = ['comic con', 'anime convention', 'fan expo', 'horror convention', 'comic and toy show'];
const MAX_ARTISTS = 150, TM = process.env.TM_BASE || 'https://app.ticketmaster.com/discovery/v2';
if (!KEY || !TOKEN) { console.error('Set TICKETMASTER_API_KEY and MB_IMPORT_TOKEN.'); process.exit(1); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let calls = 0;
async function tm(path, params) {
  const u = new URL(`${TM}/${path}`);
  for (const [k, v] of Object.entries({ apikey: KEY, ...params })) u.searchParams.set(k, String(v));
  for (let attempt = 0; attempt < 4; attempt++) {
    await sleep(230); calls++; // Ticketmaster allows 5 requests a second
    const res = await fetch(u);
    if (res.status === 429 || res.status >= 500) { await sleep(2000 * (attempt + 1)); continue; }
    if (!res.ok) { console.warn(`Ticketmaster ${res.status} for ${path}`); return null; }
    return res.json();
  }
  return null;
}

const events = new Map(), artists = new Map();
function take(json, kind) {
  for (const ev of json?._embedded?.events ?? []) {
    const row = parseEvent(ev, kind);
    if (row && (kind !== 'con' || isCon(row.name))) events.set(row.id, row);
    for (const a of ev._embedded?.attractions ?? []) { const p = parseArtist(a); if (p) artists.set(p.name.toLowerCase(), p); }
  }
}

/** Every page of one search, splitting the date window when Ticketmaster's 1,000-result cap would cut it off. */
async function sweep(params, from, to, kind) {
  const first = await tm('events.json', { ...params, startDateTime: tmTime(from), endDateTime: tmTime(to), size: 200, page: 0, sort: 'date,asc' });
  if (!first) return;
  const total = first.page?.totalElements ?? 0;
  if (total > 1000 && to - from > 2 * 864e5) {
    const mid = new Date((from.getTime() + to.getTime()) / 2);
    await sweep(params, from, mid, kind); await sweep(params, mid, to, kind); return;
  }
  take(first, kind);
  const pages = Math.min(first.page?.totalPages ?? 1, 5);
  for (let p = 1; p < pages; p++) take(await tm('events.json', { ...params, startDateTime: tmTime(from), endDateTime: tmTime(to), size: 200, page: p, sort: 'date,asc' }), kind);
}

async function site(path, body) {
  const res = await fetch(`${SITE}${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path} → ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const now = new Date(), until = new Date(now.getTime() + DAYS * 864e5);

// 1. Every concert in the home states.
for (const st of STATES) for (const [a, b] of windows(now, until, 30)) await sweep({ countryCode: 'US', stateCode: st, classificationName: 'music' }, a, b);
console.log(`states ${STATES.join(',')}: ${events.size} events, ${calls} calls`);

// 2. Nationwide tour dates for bands people follow or have listings for.
const interest = await site('/api/import/artists');
const known = new Map(Object.entries(interest?.tm ?? {}));
let looked = 0;
for (const name of (interest?.names ?? []).slice(0, MAX_ARTISTS)) {
  let id = known.get(name.toLowerCase());
  if (!id) {
    const found = await tm('attractions.json', { keyword: name, classificationName: 'music', size: 5 });
    const hit = (found?._embedded?.attractions ?? []).find((a) => norm(a.name) === norm(name));
    if (!hit) continue;
    id = hit.id; const p = parseArtist(hit); if (p) artists.set(p.name.toLowerCase(), p);
  }
  take(await tm('events.json', { attractionId: id, countryCode: 'US', size: 200, sort: 'date,asc' }));
  looked++;
}
console.log(`followed bands: ${looked} looked up, ${events.size} events total, ${calls} calls`);

// 3. Fan conventions nationwide.
for (const w of CON_WORDS) await sweep({ countryCode: 'US', keyword: w }, now, until, 'con');
console.log(`cons: ${events.size} events total, ${calls} calls`);

// 4. Save: band details first, then tour dates, in batches.
const A = [...artists.values()], E = [...events.values()];
const totals = { new: 0, updated: 0, linked: 0, skipped: 0, joined: 0 }; // joined: second listings of a show that already has a page
for (let i = 0; i < A.length; i += 400) await site('/api/import/catalog', { events: [], artists: A.slice(i, i + 400) });
for (const batch of batchesByDate(E)) {
  const r = await site('/api/import/catalog', { events: batch, artists: [] });
  for (const k of Object.keys(totals)) totals[k] += r?.[k] ?? 0;
}
const daily = await site('/api/import/daily', {});
console.log(`saved ${A.length} bands; shows ${JSON.stringify(totals)}; daily ${JSON.stringify(daily)}; ${calls} Ticketmaster calls`);
