import { addDays, type CivilDate } from '@stock-compare/core/dates';

const monthNames = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** Formats a ratio such as 0.1234 as "+12.3%". */
export function formatPercent(value: number | null | undefined, signed = true): string {
  if (value === null || value === undefined) return '—';
  const text = `${(Math.abs(value) * 100).toFixed(1).replace(/\B(?=(\d{3})+\.)/g, ',')}%`;
  if (!signed) return text;
  if (Math.abs(value) < 0.0005) return '0.0%';
  return value > 0 ? `+${text}` : `−${text}`;
}

/** Formats an index value such as 123.456 as "123.5". */
export function formatIndex(value: number): string {
  return value >= 10_000 ? Math.round(value).toLocaleString('en-US') : value.toFixed(1);
}

/** Formats a civil date as "15 Dec 2026" without touching the local time zone. */
export function formatDate(date: CivilDate): string {
  const month = monthNames[Number(date.slice(5, 7)) - 1] ?? '';
  return `${Number(date.slice(8, 10))} ${month} ${date.slice(0, 4)}`;
}

/** Formats a `YYYY-MM` month as "Dec 2026". */
export function formatMonth(month: string): string {
  return `${monthNames[Number(month.slice(5, 7)) - 1] ?? ''} ${month.slice(0, 4)}`;
}

/** Today's civil date in the device's zone (the user's notion of "today"). */
export function today(now = new Date()): CivilDate {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export type RangePreset = '1Y' | '3Y' | '5Y' | '10Y' | 'YTD' | 'Max';
export const rangePresets: readonly RangePreset[] = ['YTD', '1Y', '3Y', '5Y', '10Y', 'Max'];

/** Earliest date the Max preset asks for; listings' own coverage trims it. */
export const maxRangeStart: CivilDate = '1990-01-01';

/** Start date for a preset ending on `to`. */
export function presetStart(preset: RangePreset, to: CivilDate): CivilDate {
  const years = { '1Y': 1, '3Y': 3, '5Y': 5, '10Y': 10 } as const;
  if (preset === 'YTD') return `${to.slice(0, 4)}-01-01`;
  if (preset === 'Max') return maxRangeStart;
  const start = `${Number(to.slice(0, 4)) - years[preset]}${to.slice(4)}`;
  // 29 February minus whole years can land on a date that does not exist.
  const [y, m, d] = start.split('-').map(Number) as [number, number, number];
  const exists = new Date(Date.UTC(y, m - 1, d)).getUTCDate() === d;
  return exists ? start : addDays(start.replace(/-29$/, '-28'), 1);
}
