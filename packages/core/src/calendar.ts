import { addDays, type CivilDate, civilDate, isoWeekday } from './dates.ts';

/**
 * A trading-session calendar for one venue.
 *
 * `isSession` returns `undefined` outside the calendar's verified range, so a
 * caller can tell "closed" apart from "not known".
 */
export interface SessionCalendar {
  id: string;
  version: string;
  coverageFrom: CivilDate;
  coverageTo: CivilDate;
  isSession(date: CivilDate): boolean | undefined;
}

/**
 * Full-day closures not produced by the holiday rules: national days of
 * mourning and emergencies. Sourced from NYSE closure history.
 */
const specialClosures = new Set<CivilDate>([
  '2001-09-11',
  '2001-09-12',
  '2001-09-13',
  '2001-09-14',
  '2004-06-11',
  '2007-01-02',
  '2012-10-29',
  '2012-10-30',
  '2018-12-05',
  '2025-01-09',
]);

function nthWeekday(year: number, month: number, weekday: number, n: number): CivilDate {
  const first = civilDate(year, month, 1);
  const offset = (weekday - isoWeekday(first) + 7) % 7;
  return addDays(first, offset + (n - 1) * 7);
}

function lastWeekday(year: number, month: number, weekday: number): CivilDate {
  const last = addDays(civilDate(year, month + 1, 1), -1);
  const offset = (isoWeekday(last) - weekday + 7) % 7;
  return addDays(last, -offset);
}

/** Western (Gregorian) Easter Sunday, by the anonymous Gregorian algorithm. */
function easterSunday(year: number): CivilDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return civilDate(year, month, day);
}

/** Saturday holidays move to Friday and Sunday holidays to Monday. */
function observed(date: CivilDate): CivilDate {
  const weekday = isoWeekday(date);
  if (weekday === 6) return addDays(date, -1);
  if (weekday === 7) return addDays(date, 1);
  return date;
}

function holidays(year: number): Set<CivilDate> {
  const days: CivilDate[] = [
    nthWeekday(year, 2, 1, 3),
    addDays(easterSunday(year), -2),
    lastWeekday(year, 5, 1),
    observed(civilDate(year, 7, 4)),
    nthWeekday(year, 9, 1, 1),
    nthWeekday(year, 11, 4, 4),
    observed(civilDate(year, 12, 25)),
  ];
  // A Saturday New Year's Day is not observed on the preceding Friday.
  const newYear = civilDate(year, 1, 1);
  if (isoWeekday(newYear) !== 6) days.push(observed(newYear));
  if (year >= 1998) days.push(nthWeekday(year, 1, 1, 3));
  if (year >= 2022) days.push(observed(civilDate(year, 6, 19)));
  return new Set(days);
}

const holidayCache = new Map<number, Set<CivilDate>>();

function holidaysFor(year: number): Set<CivilDate> {
  let set = holidayCache.get(year);
  if (!set) {
    set = holidays(year);
    holidayCache.set(year, set);
  }
  return set;
}

/**
 * Rules-based full-day schedule shared by NYSE (XNYS) and Nasdaq (XNAS).
 *
 * Covers 2000 onwards: weekends, the exchange holiday rules and the listed
 * special closures. Closures announced after `version` are not included, so a
 * later unscheduled closure appears as a data gap rather than a closed session.
 */
export const usEquityCalendar: SessionCalendar = {
  id: 'us-equity',
  version: '2026-12-15',
  coverageFrom: '2000-01-01',
  coverageTo: '2027-12-31',
  isSession(date) {
    if (date < this.coverageFrom || date > this.coverageTo) return undefined;
    if (isoWeekday(date) >= 6) return false;
    if (specialClosures.has(date)) return false;
    return !holidaysFor(Number(date.slice(0, 4))).has(date);
  },
};

/**
 * Reports whether an expected session is missing strictly between two
 * consecutive observations. Returns `undefined` when the calendar cannot say.
 */
export function hasMissingSession(
  calendar: SessionCalendar,
  previous: CivilDate,
  next: CivilDate,
): boolean | undefined {
  for (let date = addDays(previous, 1); date < next; date = addDays(date, 1)) {
    const session = calendar.isSession(date);
    if (session === undefined) return undefined;
    if (session) return true;
  }
  return false;
}

/** Returns the last session on or before `date`, or `undefined` if unknown. */
export function lastSessionOnOrBefore(
  calendar: SessionCalendar,
  date: CivilDate,
): CivilDate | undefined {
  for (let day = date, steps = 0; steps < 15; day = addDays(day, -1), steps += 1) {
    const session = calendar.isSession(day);
    if (session === undefined) return undefined;
    if (session) return day;
  }
  return undefined;
}
