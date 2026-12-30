import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameShow, planImport, duplicateGroups, isResale } from '../src/lib/sameShow.ts';
import { CASES } from './same-show.cases.mjs';

test('the same-show rule', () => {
  for (const [why, a, b, want] of CASES) { assert.equal(sameShow(a, b), want, why); assert.equal(sameShow(b, a), want, `${why} (other way round)`); }
});

const night = CASES[0][1];
const ev = (id, o = {}) => ({ ...night, id, url: 'https://www.axs.com/e/1', cancelled: false, ...o });
const has = (external_id, o = {}) => ({ ...night, external_id, status: 'listed', ...o });
const plan = (events, known = []) => { const p = planImport(events, known); return { ...p, ids: p.events.map((e) => e.id), moves: p.relink.map((r) => `${r.from}>${r.to}`) }; };

test('a new show listed twice gets one page, from the box office listing', () => {
  const p = plan([ev('Z7r9copy'), ev('G5box')]);
  assert.deepEqual([p.ids, p.moves, p.joined], [['G5box'], [], 1]);
});
test('a second listing of a show we have adds nothing, whichever way round', () => {
  assert.deepEqual(plan([ev('G5box'), ev('Z7r9copy')], [has('G5box')]).ids, ['G5box']);
  assert.deepEqual(plan([ev('Z7r9copy'), ev('G5box')], [has('G5box')]).ids, ['G5box']);
  assert.deepEqual(plan([ev('Z7r9copy', { cancelled: true })], [has('G5box')]), { events: [], relink: [], joined: 1, ids: [], moves: [] }, 'a resale copy on its own changes nothing');
});
const HOTEL = 'https://travel.ticketmaster.com/en-US/event/1/pf?x=1';
test('a ticket and hotel package counts as a second listing, not the box office', () => {
  const name = 'Deftones | Official Ticket + Hotel Packages';
  assert.deepEqual(plan([ev('G5hotel', { name, url: HOTEL }), ev('G5box')]).ids, ['G5box']);
  assert.deepEqual(plan([ev('G5hotel', { name, url: HOTEL }), ev('G5box')], [has('G5hotel', { name, url: HOTEL })]).moves, ['G5hotel>G5box']);
  assert.deepEqual(plan([ev('Z7r9copy')], [has('G5hotel', { name, url: HOTEL })]).ids, ['Z7r9copy'], 'so it can’t stand in for a missing box office page either');
});
test('early set, late set and second night each keep their page', () => {
  assert.deepEqual(plan([ev('a', { time: '17:30' }), ev('b', { time: '20:30' }), ev('c', { date: '2031-06-18' })]).ids, ['a', 'b', 'c']);
});
test('pages that are already doubled both stay up to date until they’re merged', () => {
  const p = plan([ev('Z7r9copy'), ev('G5a'), ev('G5b', { cancelled: true })], [has('Z7r9copy'), has('G5a')]);
  assert.deepEqual([p.ids, p.moves], [['Z7r9copy', 'G5a'], []]);
});
test('a page that came from a resale copy goes over to the box office, cancelled or not', () => {
  for (const cancelled of [false, true]) {
    const p = plan([ev('Z7r9copy'), ev('G5box', { cancelled })], [has('Z7r9copy')]);
    assert.deepEqual([p.ids, p.moves, p.events[0].cancelled], [['G5box'], ['Z7r9copy>G5box'], cancelled]);
  }
});
test('a page is handed over only when both listings are there: a cancelled one to one that’s still on', () => {
  assert.deepEqual(plan([ev('G5box', { cancelled: true }), ev('G5other')], [has('G5box')]).moves, ['G5box>G5other']);
});
test('a missing listing keeps its page, wants and all, whatever else turns up', () => {
  for (const cancelled of [false, true]) assert.deepEqual([plan([ev('G5other', { cancelled })], [has('G5box')]).ids, plan([ev('G5other', { cancelled })], [has('G5box')]).moves], [['G5other'], []]);
  assert.deepEqual(plan([ev('G5box')], [has('Z7r9copy')]).moves, []);
  assert.deepEqual(plan([ev('Z7r9new')], [has('G5box')]).ids, [], 'and a resale copy of it is left out');
});
test('after a merge, the removed copy never comes back or changes the kept page', () => {
  const known = [has('G5box'), has('Z7r9copy', { status: 'removed' })];
  assert.deepEqual(plan([ev('G5box'), ev('Z7r9copy')], known).ids, ['G5box']);
  assert.deepEqual(plan([ev('Z7r9copy')], known).ids, []);
  assert.deepEqual(plan([ev('G5copy')], [has('Z7r9box'), has('G5copy', { status: 'removed' })]).moves, [], 'its id is taken, so it can’t have the page');
});
test('a show the admin took down stays down, whichever listing turns up', () => {
  assert.deepEqual(plan([ev('Z7r9copy')], [has('G5box', { status: 'removed' })]).ids, []);
  assert.deepEqual(plan([ev('G5box'), ev('Z7r9copy')], [has('G5box', { status: 'removed' })]).ids, ['G5box'], 'the database skips it');
  assert.deepEqual(plan([ev('N'), ev('Z7r9copy')], [has('Z7r9copy', { status: 'removed' }), has('G5box')]).ids, ['N'], 'unless another page for it is still up');
});
test('a fan’s own listing with no Ticketmaster id is left for the database to link', () => {
  assert.deepEqual(plan([ev('G5box')], [has(null)]).ids, ['G5box']);
});
test('nothing in, nothing out', () => assert.deepEqual(plan([]).ids, []));

/** Plays out made-up weeks against a pretend database, the way the import and the database would. */
function weeks({ runs, moves, split = false, stay = false, check }) {
  let seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const url = (id) => (isResale({ id }) ? `https://www.ticketmaster.com/event/${id}` : `https://www.axs.com/${id}`);
  for (let run = 0; run < runs; run++) {
    const pages = new Map(), slot = {}, log = [], seen = new Set(); let word = null; // word: what the box office said on the last day it was in the feed
    for (let day = 0; day < 8; day++) {
      let now = { time: '18:00', date: night.date };
      const feed = ['Z7r9x', 'Z7r9y', 'G5a', 'G5b'].filter((id) => (stay && seen.has(id)) || rnd(3)).map((id) => {
        seen.add(id);
        if (moves && !rnd(6)) slot[id] = { time: ['18:00', '18:30'][rnd(2)], date: ['2031-06-17', '2031-07-01'][rnd(2)] };
        return ev(id, { url: url(id), cancelled: rnd(3) === 0, ...(slot[id] ?? now) });
      }).sort(() => rnd(3) - 1);
      const late = ev('G5late', { time: '22:30', url: url('G5late') });
      log.push(feed.map((e) => `${e.id}@${e.date.slice(5)} ${e.time}${e.cancelled ? ' off' : ''}`).join(', '));
      const said = feed.filter((e) => !isResale(e));
      if (said.length) word = said.some((e) => !e.cancelled) ? 'listed' : 'cancelled';
      const today = [...feed, late];
      // One batch, or one per date, the way a full feed is sent.
      for (const batch of split ? [...new Set(today.map((e) => e.date))].sort().map((d) => today.filter((e) => e.date === d)) : [today]) {
        const p = planImport(batch, [...pages.values()]);
        for (const { from, to } of p.relink) {
          assert.ok(pages.has(from) && !pages.has(to), 'a page is only handed to an id nobody has');
          const was = feed.find((e) => e.id === from);
          assert.ok(was && (was.cancelled || isResale(was)), `a listing that's missing or still on keeps its page: ${from}>${to} ${log.join(' / ')}`);
          pages.set(to, { ...pages.get(from), external_id: to }); pages.delete(from);
        }
        assert.equal(new Set(p.events.map((e) => e.id)).size, p.events.length, 'no page saved twice in a batch');
        for (const e of p.events) pages.set(e.id, { ...night, date: e.date, time: e.time, external_id: e.id, status: e.cancelled ? 'cancelled' : 'listed' });
      }
      const all = [...pages.values()];
      check({ feed, word, all, mine: all.filter((x) => x.time !== '22:30'), why: `${log.join(' / ')} → ${all.map((x) => `${x.external_id}@${x.date.slice(5)} ${x.time}:${x.status}`).join(', ')}` });
    }
  }
}
test('thousands of made-up weeks: one page per show when listings come and stay, and the box office’s last word sticks', () => weeks({ runs: 4000, moves: false, stay: true, check({ feed, word, all, mine, why }) {
  assert.ok(mine.length <= 1, `one page: ${why}`); if (feed.length) assert.equal(mine.length, 1, why);
  if (word) assert.equal(mine[0].status, word, why);
  assert.equal(all.length - mine.length, 1, `the late set has its own page: ${why}`);
} }));
for (const split of [false, true]) test(`and when dates and times move, no page is ever left on old details while its listing is in the feed (${split ? 'a batch per date' : 'one batch'})`, () => weeks({ runs: 4000, moves: true, split, check({ feed, mine, why }) {
  for (const x of mine) { const e = feed.find((f) => f.id === x.external_id); if (e) assert.deepEqual([x.date, x.time, x.status], [e.date, e.time, e.cancelled ? 'cancelled' : 'listed'], why); }
  // A resale copy can wait a day when the box office page it copied has just moved away.
  for (const e of feed.filter((x) => !isResale(x))) assert.ok(mine.some((x) => x.date === e.date && x.time === e.time), `every listing’s show has a page: ${e.id} ${why}`);
} }));
test('duplicate groups keep the box office page, and leave fans’ own pages alone', () => {
  const row = (id, o = {}) => ({ ...night, id, activity: 0, source: 'ticketmaster', status: 'listed', external_id: id, url: null, created_at: '2030-01-01', ...o });
  const ids = (l) => duplicateGroups(l).map((g) => g.map((r) => r.id).join('+'));
  assert.deepEqual(ids([row('Z7r9x'), row('a')]), ['a+Z7r9x']);
  assert.deepEqual(ids([row('Z7r9x', { activity: 2 }), row('a')]), ['a+Z7r9x']);
  assert.deepEqual(ids([row('a'), row('b', { activity: 2 })]), ['b+a'], 'two box office listings: the busier one');
  assert.deepEqual(ids([row('hotel', { url: HOTEL, activity: 2 }), row('a')]), ['a+hotel'], 'never the hotel package');
  assert.deepEqual(ids([row('a'), row('fan', { source: 'user' }), row('fan2', { source: 'user' })]), []);
  assert.deepEqual(ids([row('a', { time: '17:30' }), row('b', { time: '20:30' }), row('c', { time: '22:30' })]), []);
  assert.ok(isResale({ url: 'https://www.ticketmaster.com/event/Z7r9jZ1AAAF8Z' }) && !isResale({ id: 'G5v', url: 'https://www.ticketmaster.com/x/event/0C00' }));
});
