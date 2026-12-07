/** "Guns N' Roses" → "guns-n-roses". Must match the slug column in the artists table. */
export const slugify = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const bandHref = (name: string) => `/shop/${slugify(name) || encodeURIComponent(name.toLowerCase())}`;
