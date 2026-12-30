import { CITIES } from '@/lib/cities';

/** Where MerchBabes is starting out. The Shows page and the home page list only these unless someone asks for more. */
export const HOME_STATES = ['PA', 'NJ', 'NY', 'DE', 'MD', 'DC'];
const FULL_NAMES = ['Pennsylvania', 'New Jersey', 'New York', 'Delaware', 'Maryland', 'D.C.'];
/** Places people type without a state ("Philadelphia"). */
const BARE = [...new Set(CITIES.filter((c) => HOME_STATES.includes(c.n.split(', ')[1])).map((c) => c.n.split(',')[0]))].filter((c) => c !== 'Columbia').concat('Philly', 'NYC'); // Columbia is as likely the one in South Carolina

/**
 * "City is in the home states", as one PostgREST or-group. Imported shows read "Philadelphia, PA"; ones typed by hand
 * can be "philadelphia , pa", "Camden NJ", "New York, New York" or just "Lansdale".
 */
export const HOME_CITY = [
  ...HOME_STATES.flatMap((s) => [`city.ilike."* ${s}"`, `city.ilike."*,${s}"`, `city.ilike."*, ${s},*"`]),
  ...FULL_NAMES.map((s) => `city.ilike."* ${s}"`),
  'city.ilike."Washington D*C*"',
  ...BARE.map((c) => `city.ilike."${c}"`),
].join(',');

/**
 * Jazz rooms play two or three sets a night, every night, and bury everything else in a list by date. Found by venue,
 * because the import doesn't say what kind of music a show is. Rooms that also book rock (The Iridium) stay in the list.
 */
export const JAZZ_ROOMS = ['%jazz%', 'birdland%', 'mezzrow%', 'village vanguard%', 'dizzy%s club%', 'blues alley%', 'keystone korner%', 'the django%', 'zinc bar%', 'cellar dog%', 'minton%s%', 'bar bayeux%'];

/** Leaves jazz rooms out of a query on shows. */
export function noJazz<Q extends { not: (col: string, op: string, v: string) => Q }>(q: Q): Q {
  for (const v of JAZZ_ROOMS) q = q.not('venue', 'ilike', v);
  return q;
}
