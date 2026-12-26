// Return addresses must stay on the site. Reads the TypeScript source directly so there's one copy of the rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/lib/path.ts', import.meta.url), 'utf8').replace('p: unknown, fallback = \'/\'): string', "p, fallback = '/')");
const { safePath } = await import('data:text/javascript,' + encodeURIComponent(src));
test('paths on this site pass through', () => {
  for (const p of ['/', '/wants/1?m=hi', '/me/settings#privacy', '/shop/guns-n-roses', '/people?q=a%20b', '/shows/1/ask?hero=2']) assert.equal(safePath(p, '/x'), p);
});
test('anything that could leave the site falls back', () => {
  for (const p of ['//evil.com', '/\\evil.com', '\\/evil.com', '@evil.com/x', 'https://evil.com', 'javascript:alert(1)', '/a\\b', '/\n/evil.com', '/\t/evil.com', '', null, undefined, 5, ['/a'], '/' + 'a'.repeat(3000)]) assert.equal(safePath(p, '/x'), '/x');
});
