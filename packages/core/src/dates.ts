import { z } from 'zod';

/**
 * Exchange-local civil date in `YYYY-MM-DD` form.
 *
 * Civil dates are session labels, not instants: they are never converted to the
 * JavaScript local time zone. Arithmetic runs on UTC midnight so that it is
 * independent of the host's zone and daylight-saving rules.
 */
export const civilDateSchema = z.iso.date();
export type CivilDate = z.infer<typeof civilDateSchema>;

const dayMs = 86_400_000;

function toUtcMs(date: CivilDate): number {
  return Date.UTC(
    Number(date.slice(0, 4)),
    Number(date.slice(5, 7)) - 1,
    Number(date.slice(8, 10)),
  );
}

function fromUtcMs(ms: number): CivilDate {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Returns the date `days` calendar days after `date` (negative moves back). */
export function addDays(date: CivilDate, days: number): CivilDate {
  return fromUtcMs(toUtcMs(date) + days * dayMs);
}

/** Returns the number of calendar days from `from` to `to`. */
export function daysBetween(from: CivilDate, to: CivilDate): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / dayMs);
}

/** Returns the ISO weekday: 1 is Monday and 7 is Sunday. */
export function isoWeekday(date: CivilDate): number {
  const day = new Date(toUtcMs(date)).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Builds a civil date from calendar parts; `month` is 1-based. */
export function civilDate(year: number, month: number, day: number): CivilDate {
  return fromUtcMs(Date.UTC(year, month - 1, day));
}

/** Returns the `YYYY-MM` month label of a civil date. */
export function monthOf(date: CivilDate): string {
  return date.slice(0, 7);
}
