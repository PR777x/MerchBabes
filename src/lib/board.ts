/** PostgREST filter strings treat , ( ) . : as syntax, and % _ as wildcards. Strip them from user text. */
export const cleanSearch = (q: string) => q.replace(/[,()*%_\\"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

export const today = () => new Date().toISOString().slice(0, 10);

/**
 * Several "any of these" groups that must all hold, as ONE PostgREST or-filter value.
 * Use it instead of chaining .or() calls: allOf('a.eq.1,b.eq.2', 'c.eq.3') → and(or(a.eq.1,b.eq.2),or(c.eq.3)).
 */
export function allOf(...groups: (string | null | undefined | false)[]) {
  const g = groups.filter((x): x is string => !!x);
  return `and(${g.map((x) => `or(${x})`).join(',')})`;
}

/** Wants for shows that already happened drop off the board; wants without a date stay. */
export function liveDateFilter(search: string | null, ...extra: (string | null | undefined | false)[]) {
  return allOf(`show_date.is.null,show_date.gte.${today()}`, search, ...extra);
}

export function searchFilter(q: string) {
  if (!q) return null;
  const like = `*${q}*`;
  return ['artist', 'item', 'city', 'show_name', 'venue'].map((c) => `${c}.ilike.${like}`).join(',');
}
