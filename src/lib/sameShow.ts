/**
 * Is this the same night, listed twice? Ticketmaster's feed often carries one show under two ids: the box office
 * (Ticketmaster, AXS, TicketWeb) and a resale copy. This file is the one place that decides, for the daily import and
 * the duplicate list. The database has the same rule in same_show() (SQL 0021); scripts/same-show.test.mjs and
 * supabase/tests/run.sh check both against the same examples, so change them together.
 *
 * No imports here: the tests load this file on its own.
 */
export type Night = { name: string; lineup: string[]; date: string; time: string; venue: string; city: string; address?: string };

export const norm = (s: string | null | undefined) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const venueKey = (s: string) => norm(s.replace(/^\s*the\s+/i, ''));
const stateOf = (city: string) => norm(city.split(',').slice(1).join(','));
/** "131 West 3rd Street" and "131 W. 3rd St" → "131 w 3rd". The number alone isn't enough: every town has a 100 Something St. */
const street = (a?: string) => { const m = /^\s*(\d+)\s+(?:(n|s|e|w|north|south|east|west)\.?\s+)?([a-z0-9]+)/i.exec(a ?? ''); return m ? `${m[1]} ${(m[2] ?? '').slice(0, 1)} ${m[3]}`.toLowerCase() : ''; };
/** A pass covers several nights, or is an extra on top of a ticket, so it's never "the same show" as one of the nights.
 *  A "Ticket + Hotel Package" is for one night, so it does count as that show. */
const PASS = /\b(pass|passes|(?<!hotel )packages?|subscriptions?|(\d+|two|three|four)[\s-]*(day|night)s?|weekend[\s-]*(ticket|ga|vip|admission)s?|weekender)\b/i;
/** "(Early Show)" and "(Late Show)" are two shows, even when the feed gives both the same time. */
const SET = /\b(early|late|matinee|evening|1st|2nd|first|second)[\s-]+(show|set|performance)\b|\bmatinee\b/i;
const setOf = (s: string) => norm(SET.exec(s)?.[1] ?? SET.exec(s)?.[0]);

function sameVenue(a: Night, b: Night) {
  const x = venueKey(a.venue), y = venueKey(b.venue);
  if (!x || !y) return false;
  const sameCity = norm(a.city) === norm(b.city), sameStreet = !!street(a.address) && street(a.address) === street(b.address);
  // The town is sometimes the neighborhood ("Forest Hills") and sometimes the city ("Queens"), so the street settles it.
  if (!sameCity) return x === y && sameStreet && !!stateOf(a.city) && stateOf(a.city) === stateOf(b.city);
  if (x === y) return true;
  if (Math.min(x.length, y.length) >= 5 && (x.includes(y) || y.includes(x))) return true; // "Blue Note Jazz Club" / "Blue Note Jazz Club - NY"
  return sameStreet;
}

/**
 * Same date, same start time to the minute, same venue, same headliner. An early and a late set differ by time and a run
 * differs by date, so both stay separate. A missing time proves nothing, so those stay separate too.
 */
export function sameShow(a: Night, b: Night) {
  if (a.date !== b.date || !a.time || a.time !== b.time) return false;
  if (PASS.test(a.name) !== PASS.test(b.name) || setOf(a.name) !== setOf(b.name)) return false;
  const h = norm(a.lineup[0] || a.name), g = norm(b.lineup[0] || b.name);
  const n = norm(a.name), m = norm(b.name);
  return ((!!h && h === g) || (!!n && n === m)) && sameVenue(a, b);
}

/** Not the box office: a resale copy (Ticketmaster ids that start Z7r9) or a ticket + hotel package. The box office listing is the better one to keep. */
export const isResale = (x: { id?: string | null; url?: string | null }) => /^Z7r9/i.test(x.id ?? '') || /ticketmaster\.com\/event\/Z7r9|\/\/travel\.ticketmaster\.com\//i.test(x.url ?? '');

// ===== The daily import =====
export type ImportEvent = Night & { id: string; url?: string | null; cancelled?: boolean; [k: string]: unknown };
export type KnownShow = Night & { external_id: string | null; status: string; url?: string | null };
export type ImportPlan = { events: ImportEvent[]; relink: { from: string; to: string }[]; joined: number };

/**
 * Decides what the import should save, so a second listing of a show never becomes a second page.
 *
 * A page always belongs to one listing (its external_id) and is filled in from that listing alone. So the plan never saves
 * one listing's details on another's page. It hands a page over (`relink`) only when both listings are here, for the same
 * night and time, and the other one is better: box office instead of resale, or box office still on instead of cancelled.
 *
 * A listing that's missing proves nothing (postponed with no date yet, out of range, a bad morning at Ticketmaster), and
 * fans' wants are on its page, so that page is never handed over. A resale copy of it is left out; a box office listing
 * gets a page of its own, and the duplicate list picks it up if it was a copy after all.
 * `known` is every show already saved on the dates in this batch, removed ones included.
 */
export function planImport(events: ImportEvent[], known: KnownShow[]): ImportPlan {
  const byId = new Map(known.filter((k) => k.external_id).map((k) => [k.external_id as string, k]));
  const out = new Map<string, ImportEvent>(), relink = new Map<string, string>();
  const isLive = (e: ImportEvent) => !!byId.get(e.id) && byId.get(e.id)!.status !== 'removed';
  let joined = 0;

  for (const e of events) if (isLive(e)) out.set(e.id, e);
  // Box office listings first, then ones still on, so they're the ones a new page is made from.
  const rest = events.filter((e) => !isLive(e))
    .sort((a, b) => Number(isResale(a)) - Number(isResale(b)) || Number(!!a.cancelled) - Number(!!b.cancelled));
  for (const e of rest) {
    const removed = byId.has(e.id); // we took this listing's own page down (or joined it to another), so it can't have one
    const twins = [...out.values()].filter((x) => sameShow(x, e));
    if (twins.length) {
      joined++;
      const x = twins.find((t) => !isResale(t)) ?? twins[0]; // two pages already: the box office one speaks for the show
      const better = !isResale(e) && (isResale(x) || (!!x.cancelled && !e.cancelled));
      if (better && !removed && byId.has(x.id)) { relink.set(x.id, e.id); out.delete(x.id); out.set(e.id, e); }
      continue;
    }
    const pages = known.filter((k) => k.external_id && sameShow(k, e)), up = pages.filter((k) => k.status !== 'removed');
    const copy = isResale(e) && up.some((k) => !isResale({ id: k.external_id, url: k.url }) && !out.has(k.external_id!));
    const takenDown = !removed && !up.length && pages.length > 0; // by the admin, whichever listing turns up
    if (copy || takenDown) joined++;
    else out.set(e.id, e);
  }
  return { events: [...out.values()], relink: [...relink].map(([from, to]) => ({ from, to })), joined };
}

// ===== The duplicate list =====
export type Listed = Night & { id: string; activity: number; source: string; status: string; external_id: string | null; url?: string | null; created_at: string };

/**
 * Best page first: the box office listing (its tickets, its word on whether the show is on), then one that's still on, then
 * the busiest, then the oldest. Wants and the rest move to it, so being busy matters little.
 */
export const betterPage = (a: Listed, b: Listed) =>
  Number(isResale({ id: a.external_id, url: a.url })) - Number(isResale({ id: b.external_id, url: b.url }))
  || Number(b.status === 'listed') - Number(a.status === 'listed') || b.activity - a.activity
  || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

/**
 * Groups of pages that are the same show: the one to keep, then its copies. Each copy matches the kept page directly.
 * Imported pages only. A page a fan made is theirs to edit, and goes away if they delete their account, so nobody else's
 * wants should be moved onto it, and it shouldn't be taken from them.
 */
export function duplicateGroups(rows: Listed[]): Listed[][] {
  const slots = new Map<string, Listed[][]>();
  for (const r of rows.filter((x) => x.source === 'ticketmaster').sort(betterPage)) {
    const slot = slots.get(`${r.date} ${r.time}`) ?? [];
    const group = slot.find(([keep]) => sameShow(keep, r));
    if (group) group.push(r); else slot.push([r]);
    slots.set(`${r.date} ${r.time}`, slot);
  }
  return [...slots.values()].flat().filter((g) => g.length > 1).sort((a, b) => (a[0].date + a[0].time + a[0].name).localeCompare(b[0].date + b[0].time + b[0].name));
}
