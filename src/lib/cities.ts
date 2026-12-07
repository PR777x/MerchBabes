// City coordinates ported from the beta board. Distance and travel estimates work for these metros
// without calling a geocoding service.
const RAW = `New York, NY|40.71|-74.01
Brooklyn, NY|40.68|-73.94
Queens, NY|40.73|-73.79
Uniondale, NY|40.70|-73.59
Wantagh, NY|40.68|-73.51
Port Chester, NY|41.00|-73.67
Albany, NY|42.65|-73.76
Saratoga Springs, NY|43.08|-73.78
Syracuse, NY|43.05|-76.15
Rochester, NY|43.16|-77.61
Buffalo, NY|42.89|-78.88
Newark, NJ|40.74|-74.17
East Rutherford, NJ|40.81|-74.07
Holmdel, NJ|40.35|-74.18
Asbury Park, NJ|40.22|-74.01
Atlantic City, NJ|39.36|-74.42
Camden, NJ|39.93|-75.12
Trenton, NJ|40.22|-74.76
Philadelphia, PA|39.95|-75.17
Lansdale, PA|40.24|-75.28
Norristown, PA|40.12|-75.34
King of Prussia, PA|40.09|-75.40
Allentown, PA|40.60|-75.49
Bethlehem, PA|40.63|-75.37
Reading, PA|40.34|-75.93
Lancaster, PA|40.04|-76.31
Harrisburg, PA|40.27|-76.88
Hershey, PA|40.29|-76.65
Scranton, PA|41.41|-75.66
Wilkes-Barre, PA|41.25|-75.88
State College, PA|40.79|-77.86
Pittsburgh, PA|40.44|-80.00
Erie, PA|42.13|-80.09
Wilmington, DE|39.74|-75.55
Dover, DE|39.16|-75.52
Baltimore, MD|39.29|-76.61
Columbia, MD|39.20|-76.86
Silver Spring, MD|38.99|-77.03
Washington, DC|38.91|-77.04
Bristow, VA|38.72|-77.54
Richmond, VA|37.54|-77.44
Charlottesville, VA|38.03|-78.48
Virginia Beach, VA|36.85|-75.98
Boston, MA|42.36|-71.06
Mansfield, MA|42.03|-71.22
Worcester, MA|42.26|-71.80
Providence, RI|41.82|-71.41
Hartford, CT|41.76|-72.68
New Haven, CT|41.31|-72.92
Uncasville, CT|41.43|-72.11
Portland, ME|43.66|-70.26
Bangor, ME|44.80|-68.77
Manchester, NH|42.99|-71.46
Burlington, VT|44.48|-73.21
Cleveland, OH|41.50|-81.69
Columbus, OH|39.96|-83.00
Cincinnati, OH|39.10|-84.51
Mansfield, OH|40.76|-82.52
Detroit, MI|42.33|-83.05
Clarkston, MI|42.74|-83.42
Grand Rapids, MI|42.96|-85.67
Chicago, IL|41.88|-87.63
Rosemont, IL|41.99|-87.87
Tinley Park, IL|41.57|-87.78
Milwaukee, WI|43.04|-87.91
Madison, WI|43.07|-89.40
Minneapolis, MN|44.98|-93.27
St. Paul, MN|44.95|-93.09
Indianapolis, IN|39.77|-86.16
Noblesville, IN|40.05|-86.01
Louisville, KY|38.25|-85.76
Lexington, KY|38.04|-84.50
Nashville, TN|36.16|-86.78
Manchester, TN|35.48|-86.09
Memphis, TN|35.15|-90.05
Knoxville, TN|35.96|-83.92
Atlanta, GA|33.75|-84.39
Alpharetta, GA|34.08|-84.29
Savannah, GA|32.08|-81.09
Charlotte, NC|35.23|-80.84
Raleigh, NC|35.78|-78.64
Asheville, NC|35.60|-82.55
Charleston, SC|32.78|-79.93
Columbia, SC|34.00|-81.03
Myrtle Beach, SC|33.69|-78.89
Jacksonville, FL|30.33|-81.66
Daytona Beach, FL|29.21|-81.02
Orlando, FL|28.54|-81.38
Tampa, FL|27.95|-82.46
St. Petersburg, FL|27.77|-82.64
West Palm Beach, FL|26.71|-80.05
Fort Lauderdale, FL|26.12|-80.14
Miami, FL|25.76|-80.19
Birmingham, AL|33.52|-86.80
New Orleans, LA|29.95|-90.07
Houston, TX|29.76|-95.37
The Woodlands, TX|30.17|-95.46
Dallas, TX|32.78|-96.80
Fort Worth, TX|32.76|-97.33
Austin, TX|30.27|-97.74
San Antonio, TX|29.42|-98.49
El Paso, TX|31.76|-106.49
Oklahoma City, OK|35.47|-97.52
Tulsa, OK|36.15|-95.99
Kansas City, MO|39.10|-94.58
St. Louis, MO|38.63|-90.20
Omaha, NE|41.26|-95.93
Des Moines, IA|41.59|-93.62
Denver, CO|39.74|-104.99
Morrison, CO|39.65|-105.19
Colorado Springs, CO|38.83|-104.82
Salt Lake City, UT|40.76|-111.89
Albuquerque, NM|35.08|-106.65
Phoenix, AZ|33.45|-112.07
Tucson, AZ|32.22|-110.97
Las Vegas, NV|36.17|-115.14
Reno, NV|39.53|-119.81
Los Angeles, CA|34.05|-118.24
Inglewood, CA|33.96|-118.35
Anaheim, CA|33.84|-117.91
Indio, CA|33.72|-116.22
San Diego, CA|32.72|-117.16
San Francisco, CA|37.77|-122.42
Oakland, CA|37.80|-122.27
San Jose, CA|37.34|-121.89
Mountain View, CA|37.39|-122.08
Sacramento, CA|38.58|-121.49
Fresno, CA|36.74|-119.79
Portland, OR|45.52|-122.68
Eugene, OR|44.05|-123.09
Seattle, WA|47.61|-122.33
Tacoma, WA|47.25|-122.44
George, WA|47.08|-119.86
Spokane, WA|47.66|-117.43
Boise, ID|43.62|-116.20
Anchorage, AK|61.22|-149.90
Honolulu, HI|21.31|-157.86
Toronto, ON|43.65|-79.38
Montreal, QC|45.50|-73.57
Vancouver, BC|49.28|-123.12
Mexico City, MX|19.43|-99.13
London, UK|51.51|-0.13
Manchester, UK|53.48|-2.24
Paris, FR|48.86|2.35
Berlin, DE|52.52|13.40
Tokyo, JP|35.68|139.69
Sydney, AU|-33.87|151.21`;

export type City = { n: string; lat: number; lon: number };
export const CITIES: City[] = RAW.split('\n').map((l) => { const [n, lat, lon] = l.split('|'); return { n, lat: +lat, lon: +lon }; });

export const normCity = (s: string | null | undefined) =>
  String(s ?? '').toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ').trim();
const BY_NAME = new Map(CITIES.map((c) => [normCity(c.n), c]));

/** Finds a known city from free text like "Philly" (no), "Philadelphia" or "philadelphia, pa" (yes). */
export function geo(s: string | null | undefined): City | null {
  const k = normCity(s);
  if (!k) return null;
  const hit = BY_NAME.get(k);
  if (hit) return hit;
  const base = k.split(',')[0].trim();
  return CITIES.find((c) => normCity(c.n).split(',')[0] === base) ?? null;
}

export function miles(a: City, b: City) {
  const R = 3958.8, r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function bearing(a: City, b: City) {
  const r = (x: number) => (x * Math.PI) / 180;
  const y = Math.sin(r(b.lon - a.lon)) * Math.cos(r(b.lat));
  const x = Math.cos(r(a.lat)) * Math.sin(r(b.lat)) - Math.sin(r(a.lat)) * Math.cos(r(b.lat)) * Math.cos(r(b.lon - a.lon));
  return Math.atan2(y, x);
}

export const hm = (h: number) => { const m = Math.round(h * 60); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`; };

/** Rough door-to-door estimates from straight-line distance. */
export function travel(mi: number) {
  const road = mi * 1.18;
  return { road, drive: road / 55, rail: mi <= 120 ? (mi * 1.3) / 32 + 0.5 : null, fly: mi >= 250 ? mi / 460 + 2.75 : null };
}
