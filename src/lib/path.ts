/**
 * A path on this site, or `fallback`. Used for every "send them back to…" address, because those can be changed by
 * whoever sends the form. Must start with a single "/": "//host", "/\host" and "@host" would all leave the site.
 */
export function safePath(p: unknown, fallback = '/'): string {
  return typeof p === 'string' && p.length <= 2000 && /^\/(?![/\\])[^\u0000-\u0020\u007f\\]*$/.test(p) ? p : fallback;
}
