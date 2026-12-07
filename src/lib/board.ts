/** PostgREST filter strings treat , ( ) . : as syntax, and % _ as wildcards. Strip them from user text. */
export const cleanSearch = (q: string) => q.replace(/[,()*%_\\"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

export const today = () => new Date().toISOString().slice(0, 10);

/** Wants for shows that already happened drop off the board; wants without a date stay. */
export function liveDateFilter(search: string | null) {
  const date = `or(show_date.is.null,show_date.gte.${today()})`;
  return search ? `and(${date},or(${search}))` : `and(${date})`;
}

export function searchFilter(q: string) {
  if (!q) return null;
  const like = `*${q}*`;
  return ['artist', 'item', 'city', 'show_name', 'venue'].map((c) => `${c}.ilike.${like}`).join(',');
}
