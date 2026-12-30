/**
 * What the sign-in page says someone was about to do. A page can name it (`why`); otherwise it's read from where they're
 * headed. No imports: scripts/sign-in-reason.test.mjs loads this file on its own.
 */
const REASONS: Record<string, { title: string; line?: string }> = {
  going: { title: 'Sign in to say you’re going', line: 'You’ll come right back to the show. Tap “I’m going” there.' },
  offer: { title: 'Sign in to offer to grab this', line: 'You’ll come right back to this want.' },
  claim: { title: 'Sign in to claim this', line: 'You’ll come right back to this drop.' },
  follow: { title: 'Sign in to follow this band', line: 'You’ll come right back to where you were. Tap follow there.' },
  person: { title: 'Sign in to follow people', line: 'You’ll come right back to where you were.' },
  want: { title: 'Sign in to post your want', line: 'The want form opens as soon as you’re in.' },
  drop: { title: 'Sign in to post your drop', line: 'The drop form opens as soon as you’re in.' },
  show: { title: 'Sign in to add a show', line: 'The show form opens as soon as you’re in.' },
  ask: { title: 'Sign in to ask a hero to grab something' },
  deals: { title: 'Sign in to see your deals' },
  notices: { title: 'Sign in to see your notices' },
  back: { title: 'Sign in to keep going', line: 'You’ll come right back to where you were.' },
};
const BY_PATH: [RegExp, string][] = [
  [/^\/wants\/new$/, 'want'], [/^\/drops\/new$/, 'drop'], [/^\/shows\/new$/, 'show'], [/^\/shows\/[^/]+\/ask$/, 'ask'],
  [/^\/people$/, 'person'], [/^\/orders(\/|$)/, 'deals'], [/^\/notifications(\/|$)/, 'notices'], [/^\/(wants|drops|shows|shop|u|me|tonight)(\/|$)/, 'back'],
];

export const isReason = (why: unknown): why is string => typeof why === 'string' && Object.hasOwn(REASONS, why);

export function signInReason(next: string, why?: unknown): { title: string; line?: string } {
  if (isReason(why)) return REASONS[why];
  const path = next.split(/[?#]/)[0];
  const hit = BY_PATH.find(([re]) => re.test(path));
  return hit ? REASONS[hit[1]] : { title: 'Sign in' };
}

/** Link to the sign-in page that comes back to `next` afterwards. */
export const loginHref = (next: string, why?: string) => `/login?next=${encodeURIComponent(next)}${why ? `&why=${why}` : ''}`;
