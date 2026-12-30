import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signInReason, loginHref } from '../src/lib/signInReason.ts';

test('the sign-in page names what you were doing', () => {
  for (const [next, why, title] of [
    ['/wants/new', undefined, 'Sign in to post your want'], ['/wants/new?show_id=1&artist=Ghost', undefined, 'Sign in to post your want'],
    ['/drops/new', undefined, 'Sign in to post your drop'], ['/shows/new', undefined, 'Sign in to add a show'],
    ['/shows/1', 'going', 'Sign in to say you’re going'], ['/shows/1', 'follow', 'Sign in to follow this band'],
    ['/wants/1', 'offer', 'Sign in to offer to grab this'], ['/shows/1/ask?hero=2', undefined, 'Sign in to ask a hero to grab something'],
    ['/wants/1', undefined, 'Sign in to keep going'], ['/', undefined, 'Sign in'], ['/', 'nonsense', 'Sign in'], ['/', '__proto__', 'Sign in'], ['/', ['going'], 'Sign in'],
  ]) assert.equal(signInReason(next, why).title, title, `${next} ${why}`);
});
test('the way back survives in the link', () => {
  assert.equal(loginHref('/shows/1?a=b&c=d', 'going'), '/login?next=%2Fshows%2F1%3Fa%3Db%26c%3Dd&why=going');
  assert.equal(loginHref('/people'), '/login?next=%2Fpeople');
});
