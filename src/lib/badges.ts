export type Badge = { key: string; label: string; why: string };

const FOUNDING_BEFORE = '2027-06-01';

export function badgesFor(x: { created_at: string; hero: number; fan: number; fulfilled: number; shows: number; follows: number }): Badge[] {
  const out: Badge[] = [];
  if (x.created_at < FOUNDING_BEFORE) out.push({ key: 'founding', label: 'Founding member', why: 'Joined MerchBabes during the beta.' });
  if (x.hero > 0) out.push({ key: 'hero', label: 'Hero', why: 'Has grabbed merch for another fan.' });
  if (x.fulfilled > 0 || x.fan > 0) out.push({ key: 'secured', label: 'Merch secured', why: 'Got merch through the board.' });
  if (x.shows >= 5) out.push({ key: 'regular', label: 'Show regular', why: 'Marked going to 5 or more shows.' });
  if (x.follows >= 10) out.push({ key: 'loyal', label: 'Deep cuts', why: 'Follows 10 or more artists.' });
  return out;
}
