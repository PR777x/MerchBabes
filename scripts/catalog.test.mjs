import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEvent, parseArtist, pickImage, isCon, norm, windows, batchesByDate } from './catalog.mjs';

const ev = (over = {}) => ({
  id: 'G5v', name: 'Ghost: Skeletour', url: 'https://www.ticketmaster.com/event/1',
  dates: { start: { localDate: '2031-05-01', localTime: '19:30:00' }, status: { code: 'onsale' } },
  classifications: [{ segment: { name: 'Music' }, genre: { name: 'Rock' } }],
  images: [{ ratio: '4_3', width: 305, url: 'https://s1.ticketm.net/small.jpg' }, { ratio: '16_9', width: 1024, url: 'https://s1.ticketm.net/wide.jpg' }],
  _embedded: { venues: [{ name: 'Wells Fargo Center', city: { name: 'Philadelphia' }, state: { stateCode: 'PA' }, address: { line1: '3601 S Broad St' } }],
    attractions: [{ name: 'Ghost' }, { name: 'Spiritbox' }, { name: 'Ghost' }] },
  ...over,
});

test('parses a normal concert', () => {
  const r = parseEvent(ev());
  assert.equal(r.kind, 'concert'); assert.equal(r.city, 'Philadelphia, PA'); assert.equal(r.time, '19:30');
  assert.deepEqual(r.lineup, ['Ghost', 'Spiritbox']); assert.equal(r.image, 'https://s1.ticketm.net/wide.jpg');
  assert.equal(r.cancelled, false); assert.equal(r.note, '');
});
test('skips parking, upgrades and TBA dates', () => {
  assert.equal(parseEvent(ev({ name: 'Ghost - Parking Pass' })), null);
  assert.equal(parseEvent(ev({ name: 'Ghost VIP Package Upgrade' })), null);
  assert.equal(parseEvent(ev({ dates: { start: { localDate: '2031-05-01', dateTBA: true } } })), null);
  assert.equal(parseEvent(ev({ _embedded: { attractions: [] } })), null);
});
test('flags festivals, cancellations and reschedules', () => {
  assert.equal(parseEvent(ev({ name: 'Sick New World Festival' })).kind, 'festival');
  assert.equal(parseEvent(ev({ dates: { start: { localDate: '2031-05-01' }, status: { code: 'cancelled' } } })).cancelled, true);
  assert.equal(parseEvent(ev({ dates: { start: { localDate: '2031-05-01' }, status: { code: 'rescheduled' } } })).note, 'Rescheduled');
});
test('cons keep the con kind', () => {
  assert.equal(parseEvent(ev({ name: 'Philly Comic Con', classifications: [{ segment: { name: 'Miscellaneous' } }] }), 'con').kind, 'con');
  assert.equal(isCon('Anime NYC'), true); assert.equal(isCon('Metallica'), false);
});
test('drops non-https links and junk genres', () => {
  const a = parseArtist({ id: 'K8', name: 'Ghost', classifications: [{ genre: { name: 'Undefined' } }],
    externalLinks: { homepage: [{ url: 'https://ghost-official.com' }], instagram: [{ url: 'http://insecure' }] }, images: [] });
  assert.deepEqual(a.links, { homepage: 'https://ghost-official.com' }); assert.equal(a.genre, ''); assert.equal(a.image, null);
});
test('helpers', () => {
  assert.equal(norm("Guns N' Roses"), 'gunsnroses');
  assert.equal(pickImage([{ url: 'http://x' }]), null);
  assert.equal(pickImage([{ ratio: '16_9', width: 1024, fallback: true, url: 'https://s1.ticketm.net/dam/a/1/x.jpg' }]), null, 'Ticketmaster fallback photos are skipped');
  assert.equal(pickImage([{ ratio: '16_9', width: 1024, url: 'https://s1.ticketm.net/dam/c/8cf/genre_RETINA_16_9.jpg' }]), null, 'genre stand-ins are skipped');
  assert.equal(pickImage([{ ratio: '16_9', width: 1024, fallback: true, url: 'https://s1.ticketm.net/dam/c/x.jpg' }, { ratio: '16_9', width: 1024, url: 'https://s1.ticketm.net/dam/a/real.jpg' }]), 'https://s1.ticketm.net/dam/a/real.jpg');
  const w = windows(new Date('2031-01-01T00:00:00Z'), new Date('2031-03-02T00:00:00Z'), 30);
  assert.equal(w.length, 2);
});
test('batches never split a night, so both listings of a show are looked at together', () => {
  const day = (date, n) => Array.from({ length: n }, (_, i) => ({ id: `${date}-${i}`, date, time: '19:00' }));
  const b = batchesByDate([...day('2031-01-02', 5), ...day('2031-01-01', 6), ...day('2031-01-03', 25)], 10);
  assert.deepEqual(b.map((x) => x.length), [6, 5, 10, 10, 5]);
  assert.equal(b.flat().length, 36); assert.ok(b[0].every((e) => e.date === '2031-01-01'));
  assert.deepEqual(batchesByDate([]), []);
});
