// Pure helpers for the daily tour-date import (no network). Tested by scripts/catalog.test.mjs.

const JUNK = /\b(parking|vip (package|upgrade|experience)|upgrade|shuttle|tailgate|camping|locker|gift card|add-?on|fast lane|premium seating|suite|hotel package|merch(andise)? (bundle|voucher))\b/i;
const CON = /(comic[\s-]?con|anime|fan ?expo|\bcon\b|convention|cosplay|horror ?con|toy show)/i;
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const httpsOnly = (u) => (typeof u === 'string' && /^https:\/\//.test(u) && u.length <= 500 ? u : null);

/** Ticketmaster's stand-in photos (one per genre, shared by every band without its own): flagged `fallback`, served from /dam/c/. */
export const isStockImage = (u) => typeof u === 'string' && /ticketm\.net\/dam\/c\//i.test(u);

/** Picks a wide image around 640–1280px from Ticketmaster's image list. Skips the genre stand-ins, so a band without a real photo gets none. */
export function pickImage(images) {
  const list = (images ?? []).filter((i) => httpsOnly(i?.url) && !i.fallback && !isStockImage(i.url));
  if (!list.length) return null;
  const wide = list.filter((i) => i.ratio === '16_9' && i.width >= 640 && i.width <= 1280).sort((a, b) => b.width - a.width);
  return (wide[0] ?? [...list].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]).url;
}

/** Ticketmaster event → the row shape import_catalog() accepts, or null to skip it. */
export function parseEvent(ev, forcedKind) {
  const start = ev?.dates?.start ?? {};
  const v = ev?._embedded?.venues?.[0];
  if (!ev?.id || !v || !start.localDate || start.dateTBA || start.dateTBD) return null;
  const name = clean(ev.name);
  if (!name || JUNK.test(name)) return null;
  const city = clean(v.city?.name);
  if (!city) return null;
  const region = clean(v.state?.stateCode || v.country?.countryCode);
  const lineup = [...new Set((ev._embedded?.attractions ?? []).map((a) => clean(a?.name)).filter(Boolean))].slice(0, 12);
  const seg = ev.classifications?.[0]?.segment?.name;
  const kind = forcedKind ?? (/\bfest(ival)?\b/i.test(name) ? 'festival' : seg === 'Music' ? 'concert' : CON.test(name) ? 'con' : 'other');
  const code = ev.dates?.status?.code;
  return {
    id: String(ev.id).slice(0, 80), kind, name: name.slice(0, 100), lineup: lineup.length ? lineup : [name.slice(0, 60)],
    date: start.localDate, time: /^\d{2}:\d{2}/.test(start.localTime ?? '') ? start.localTime.slice(0, 5) : '',
    venue: clean(v.name).slice(0, 100), address: clean(v.address?.line1).slice(0, 140), city: (region ? `${city}, ${region}` : city).slice(0, 60),
    url: httpsOnly(ev.url), image: pickImage(ev.images),
    cancelled: code === 'cancelled', note: code === 'postponed' ? 'Postponed' : code === 'rescheduled' ? 'Rescheduled' : '',
  };
}

/** Ticketmaster attraction → band profile basics. */
export function parseArtist(a) {
  const name = clean(a?.name);
  if (!name) return null;
  const genre = clean(a.classifications?.[0]?.genre?.name);
  const links = {};
  for (const k of ['homepage', 'instagram', 'spotify', 'youtube', 'facebook', 'tiktok']) {
    const u = httpsOnly(a.externalLinks?.[k]?.[0]?.url);
    if (u) links[k] = u;
  }
  return { name: name.slice(0, 80), tm_id: a.id ?? null, image: pickImage(a.images), genre: /^(undefined|other)$/i.test(genre) ? '' : genre.slice(0, 40), links };
}

export const isCon = (name) => CON.test(name) && !JUNK.test(name);
export const norm = (s) => clean(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

/** Splits [from, to) into date windows of at most `days` days, as Ticketmaster UTC timestamps. */
export function windows(from, to, days) {
  const out = [];
  for (let t = from.getTime(); t < to.getTime(); t += days * 864e5) {
    const end = Math.min(t + days * 864e5, to.getTime());
    out.push([new Date(t), new Date(end)]);
  }
  return out;
}
export const tmTime = (d) => d.toISOString().slice(0, 19) + 'Z';

/** Batches of at most `max`, split between dates, so every listing of one night travels together and copies can be spotted. */
export function batchesByDate(events, max = 400) {
  const byDate = new Map();
  for (const e of [...events].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
  const out = [];
  for (const day of byDate.values()) {
    const last = out[out.length - 1];
    if (last && last.length + day.length <= max) last.push(...day);
    else for (let i = 0; i < day.length; i += max) out.push(day.slice(i, i + max)); // a day over `max` splits by start time
  }
  return out;
}
