import { isValidISODate } from "./calendarDate";

/**
 * Vietnamese lunisolar calendar, modern civil dates (UTC+07:00).
 * Month starts: astronomical new moons, Meeus, Astronomical Algorithms
 * (2nd ed.), ch. 49. Principal solar terms: apparent solar longitude, ch. 25.
 * TT to UT uses NASA's published Delta T polynomials.
 * The month containing the winter solstice is month 11; if there are 13
 * months between two such months, the first without a principal term is leap.
 * https://www.xemamlich.uhm.vn/calrules.html
 * https://eclipse.gsfc.nasa.gov/SEcat5/deltatpoly.html
 *
 * As with astronomical calendars, predictions close to local midnight
 * are subject to ephemeris / future Delta T uncertainty.
 */
export type VietnameseLunarDate = { day: number; month: number; year: number; leap: boolean };
type LunarMonth = Omit<VietnameseLunarDate, "day"> & { start: number; end: number };

const DAY_MS = 86_400_000;
const UNIX_JD = 2440587.5;
const UTC_OFFSET = 7 / 24;
const SYNODIC = 29.530588853;
const EPOCH = 2451550.09765;
const sin = (degrees: number) => Math.sin(degrees * Math.PI / 180);
const norm = (degrees: number) => ((degrees % 360) + 360) % 360;
const julian = (date: string) => Date.parse(date + "T00:00:00Z") / DAY_MS + UNIX_JD;
const civilDay = (jd: number) => Math.floor(jd + 0.5 + UTC_OFFSET);
const toJDN = (date: string) => Math.floor(julian(date) + 0.5);

function deltaT(year: number): number {
  const t = year - 2000;
  if (year < 2005) return 63.86 + 0.3345*t - 0.060374*t**2 + 0.0017275*t**3 + 0.000651814*t**4 + 0.00002373599*t**5;
  if (year < 2050) return 62.92 + 0.32217*t + 0.005589*t*t;
  return -20 + 32*((year-1820)/100)**2 - 0.5628*(2150-year);
}

function approximateYear(jd: number): number {
  return 2000 + (jd - 2451545) / 365.2425;
}

/** Return the civil day on which the indexed new moon occurs in Vietnam. */
function newMoonDay(k: number): number {
  const t = k / 1236.85;
  const jd = EPOCH + SYNODIC*k + 0.0001337*t*t - 0.000000150*t**3 + 0.00000000073*t**4;
  const e = 1 - 0.002516*t - 0.0000074*t*t;
  const m = 2.5534 + 29.10535670*k - 0.0000014*t*t - 0.00000011*t**3;
  const mp = 201.5643 + 385.81693528*k + 0.0107582*t*t + 0.00001238*t**3 - 0.000000058*t**4;
  const f = 160.7108 + 390.67050284*k - 0.0016118*t*t - 0.00000227*t**3 + 0.000000011*t**4;
  const omega = 124.7746 - 1.56375588*k + 0.0020672*t*t + 0.00000215*t**3;
  const principal = -0.40720*sin(mp) + 0.17241*e*sin(m) + 0.01608*sin(2*mp)
    + 0.01039*sin(2*f) + 0.00739*e*sin(mp-m) - 0.00514*e*sin(mp+m)
    + 0.00208*e*e*sin(2*m) - 0.00111*sin(mp-2*f) - 0.00057*sin(mp+2*f)
    + 0.00056*e*sin(2*mp+m) - 0.00042*sin(3*mp) + 0.00042*e*sin(m+2*f)
    + 0.00038*e*sin(m-2*f) - 0.00024*e*sin(2*mp-m) - 0.00017*sin(omega)
    - 0.00007*sin(mp+2*m) + 0.00004*sin(2*mp-2*f) + 0.00004*sin(3*m)
    + 0.00003*sin(mp+m-2*f) + 0.00003*sin(2*mp+2*f) - 0.00003*sin(mp+m+2*f)
    + 0.00003*sin(mp-m+2*f) - 0.00002*sin(mp-m-2*f) - 0.00002*sin(3*mp+m)
    + 0.00002*sin(4*mp);
  const planetary = [
    [0.000325, 299.77 + 0.107408*k - 0.009173*t*t], [0.000165, 251.88 + 0.016321*k],
    [0.000164, 251.83 + 26.651886*k], [0.000126, 349.42 + 36.412478*k],
    [0.000110, 84.66 + 18.206239*k], [0.000062, 141.74 + 53.303771*k],
    [0.000060, 207.14 + 2.453732*k], [0.000056, 154.84 + 7.306860*k],
    [0.000047, 34.52 + 27.261239*k], [0.000042, 207.19 + 0.121824*k],
    [0.000040, 291.34 + 1.844379*k], [0.000037, 161.72 + 24.198154*k],
    [0.000035, 239.56 + 25.513099*k], [0.000023, 331.55 + 3.592518*k],
  ].reduce((sum, [weight, angle]) => sum + weight*sin(angle), 0);
  return civilDay(jd + principal + planetary - deltaT(approximateYear(jd))/86400);
}

/** Principal-term sector at the start of a Vietnam civil day. */
function solarSector(day: number): number {
  const ut = day - 0.5 - UTC_OFFSET;
  const t = (ut + deltaT(approximateYear(ut))/86400 - 2451545) / 36525;
  const mean = norm(280.46646 + 36000.76983*t + 0.0003032*t*t);
  const anomaly = norm(357.52911 + 35999.05029*t - 0.0001537*t*t);
  const center = (1.914602 - 0.004817*t - 0.000014*t*t)*sin(anomaly) + (0.019993 - 0.000101*t)*sin(2*anomaly) + 0.000289*sin(3*anomaly);
  const longitude = norm(mean + center - 0.00569 - 0.00478*sin(125.04 - 1934.136*t));
  return Math.floor(longitude / 30);
}

function winterMonthIndex(year: number): number {
  const last = toJDN(`${year}-12-31`);
  let k = Math.floor((last - EPOCH)/SYNODIC);
  while (newMoonDay(k+1) <= last) k++;
  while (newMoonDay(k) > last) k--;
  // Sector 9 or above means the month starts after the winter solstice.
  return solarSector(newMoonDay(k)) >= 9 ? k-1 : k;
}

function winterSpan(year: number): LunarMonth[] {
  const first = winterMonthIndex(year);
  const next = winterMonthIndex(year+1);
  const starts = Array.from({ length: next-first+1 }, (_, i) => newMoonDay(first+i));
  const leapIndex = next-first === 13
    ? starts.findIndex((d, i) => i > 0 && i < starts.length-1 && solarSector(d) === solarSector(starts[i+1]))
    : -1;
  let month = 11;
  let lunarYear = year;
  return starts.slice(0,-1).map((start, i) => {
    const leap = i === leapIndex;
    if (i && !leap) {
      month = month % 12 + 1;
      if (month === 1) lunarYear++;
    }
    return { start, end: starts[i+1], month, year: lunarYear, leap };
  });
}

const monthCache = new Map<number, LunarMonth[]>();
function monthsForYear(year: number) {
  let months = monthCache.get(year);
  if (!months) {
    months = [...winterSpan(year-1), ...winterSpan(year)];
    monthCache.set(year, months);
  }
  return months;
}

/** Date-only conversion; does not depend on the browser's timezone or Intl calendar. */
export function vietnameseLunarDate(date: string): VietnameseLunarDate | null {
  if (!isValidISODate(date)) return null;
  const year = Number(date.slice(0,4));
  if (year < 2000 || year > 2100) return null;
  const dayNumber = toJDN(date);
  const month = monthsForYear(year).find(m => dayNumber >= m.start && dayNumber < m.end);
  return month ? { day: dayNumber-month.start+1, month: month.month, year: month.year, leap: month.leap } : null;
}

export function lunarDayLabel(date: VietnameseLunarDate): string {
  return date.day === 1 ? `1/${date.month}${date.leap ? "N" : ""}` : String(date.day);
}

export function lunarDateLabel(date: VietnameseLunarDate): string {
  return `${date.day}/${date.month}/${date.year}${date.leap ? " (tháng nhuận)" : ""} âm lịch`;
}
