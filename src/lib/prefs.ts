/** Notification categories and how each one reaches you: phone alert, email, or off. Shared by server and Settings. */
export type Cat = 'deals' | 'messages' | 'asks' | 'shows' | 'bands' | 'matches' | 'people' | 'news';
export type Pref = { p: boolean; e: boolean; off: boolean };
export type Prefs = Partial<Record<Cat, Partial<Pref>>>;

/** `instant` categories email right away; the rest go in one morning email. `locked`: can't be turned off (you're mid-deal). */
export const CATS: { key: Cat; label: string; hint: string; instant: boolean; locked?: boolean; def: Pref }[] = [
  { key: 'deals', label: 'Deals', hint: 'Offers and claims on your listings, accepted deals, hand-offs, photo checks, reviews', instant: true, locked: true, def: { p: true, e: true, off: false } },
  { key: 'messages', label: 'Messages', hint: 'New messages in your deals and on your wants and drops', instant: true, def: { p: true, e: true, off: false } },
  { key: 'asks', label: 'Asks', hint: 'A fan asks you to grab something, and answers to your asks', instant: true, def: { p: true, e: true, off: false } },
  { key: 'shows', label: 'Your shows', hint: 'Wants posted for shows you’re going to, show reminders, and “show’s over” nudges', instant: false, def: { p: true, e: true, off: false } },
  { key: 'bands', label: 'Bands you follow', hint: 'New tour dates near you and new drops and wants for those bands', instant: false, def: { p: true, e: true, off: false } },
  { key: 'matches', label: 'Matches', hint: 'Saved search matches, and new drops for bands you have a want out for', instant: false, def: { p: true, e: true, off: false } },
  { key: 'people', label: 'People', hint: 'Someone you follow posts a drop or want, and new followers', instant: false, def: { p: true, e: false, off: false } },
  { key: 'news', label: 'News', hint: 'Occasional updates from MerchBabes', instant: false, def: { p: true, e: true, off: false } },
];
export const CAT_KEYS = CATS.map((c) => c.key);
export const DIGEST_CATS = CATS.filter((c) => !c.instant).map((c) => c.key);

/** Someone's effective setting for one category (their choice over the default). */
export function prefFor(prefs: Prefs | null | undefined, cat: Cat): Pref {
  const def = CATS.find((c) => c.key === cat)?.def ?? { p: true, e: true, off: false };
  const mine = prefs?.[cat] ?? {};
  const locked = CATS.find((c) => c.key === cat)?.locked;
  const off = !locked && !!mine.off;
  return { p: !off && (mine.p ?? def.p), e: !off && (mine.e ?? def.e), off };
}
