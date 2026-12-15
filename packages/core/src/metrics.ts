import { type CivilDate, daysBetween, monthOf } from './dates.ts';

/** One observation in the metric window. `gapBefore` marks a missing session before it. */
export interface MetricPoint {
  date: CivilDate;
  value: number;
  gapBefore: boolean;
}

export interface DatedReturn {
  date: CivilDate;
  value: number;
}

export interface MonthReturn {
  month: string;
  value: number;
}

export interface SeriesMetrics {
  startDate: CivilDate;
  endDate: CivilDate;
  observations: number;
  totalReturn: number | null;
  cagr: number | null;
  volatility: number | null;
  maxDrawdown: { value: number; peakDate: CivilDate; troughDate: CivilDate } | null;
  bestSession: DatedReturn | null;
  worstSession: DatedReturn | null;
  bestMonth: MonthReturn | null;
  worstMonth: MonthReturn | null;
  /** Session returns left out because they span a data gap. */
  excludedReturns: number;
}

/** Minimum calendar days for CAGR, to avoid annualizing short windows. */
export const minCagrDays = 365;
/** Minimum number of daily returns for volatility. */
export const minVolatilityReturns = 20;

/**
 * Computes the ADR 0004 metrics for an ordered series of positive values.
 *
 * `completeMonthEnd` reports whether the final observation closes its calendar
 * month; when it does not, the last month is partial and excluded from the
 * month extremes. Returns `undefined` for an empty series.
 */
export function computeMetrics(
  points: readonly MetricPoint[],
  completeMonthEnd: boolean,
): SeriesMetrics | undefined {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return undefined;

  const days = daysBetween(first.date, last.date);
  const growth = last.value / first.value;
  const twoPoints = points.length >= 2;

  const logReturns: number[] = [];
  let bestSession: DatedReturn | null = null;
  let worstSession: DatedReturn | null = null;
  let excludedReturns = 0;
  for (let i = 1; i < points.length; i += 1) {
    const previous = points[i - 1];
    const point = points[i];
    if (!previous || !point) continue;
    if (point.gapBefore) {
      excludedReturns += 1;
      continue;
    }
    const simple = point.value / previous.value - 1;
    logReturns.push(Math.log(point.value / previous.value));
    if (!bestSession || simple > bestSession.value)
      bestSession = { date: point.date, value: simple };
    if (!worstSession || simple < worstSession.value)
      worstSession = { date: point.date, value: simple };
  }

  return {
    startDate: first.date,
    endDate: last.date,
    observations: points.length,
    totalReturn: twoPoints ? growth - 1 : null,
    cagr: twoPoints && days >= minCagrDays ? growth ** (365.25 / days) - 1 : null,
    volatility: annualizedVolatility(logReturns, days),
    maxDrawdown: twoPoints ? maxDrawdown(points) : null,
    bestSession,
    worstSession,
    ...monthExtremes(points, completeMonthEnd),
    excludedReturns,
  };
}

function annualizedVolatility(logReturns: readonly number[], days: number): number | null {
  const n = logReturns.length;
  if (n < minVolatilityReturns || days <= 0) return null;
  const mean = logReturns.reduce((sum, r) => sum + r, 0) / n;
  const variance = logReturns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (n - 1);
  const years = days / 365.25;
  return Math.sqrt(variance) * Math.sqrt(n / years);
}

function maxDrawdown(points: readonly MetricPoint[]): SeriesMetrics['maxDrawdown'] {
  const first = points[0];
  if (!first) return null;
  let peak = first;
  let worst = { value: 0, peakDate: first.date, troughDate: first.date };
  for (const point of points) {
    if (point.value > peak.value) peak = point;
    const drawdown = point.value / peak.value - 1;
    if (drawdown < worst.value)
      worst = { value: drawdown, peakDate: peak.date, troughDate: point.date };
  }
  return worst;
}

/**
 * Best and worst complete calendar months: each month's return runs from the
 * previous month's last observation to its own last observation. The window's
 * first month only provides a base, and its last month counts only when
 * `completeMonthEnd` is true.
 */
function monthExtremes(
  points: readonly MetricPoint[],
  completeMonthEnd: boolean,
): Pick<SeriesMetrics, 'bestMonth' | 'worstMonth'> {
  const monthEnds: { month: string; value: number }[] = [];
  for (const point of points) {
    const month = monthOf(point.date);
    const lastEnd = monthEnds.at(-1);
    if (lastEnd?.month === month) lastEnd.value = point.value;
    else monthEnds.push({ month, value: point.value });
  }
  if (!completeMonthEnd) monthEnds.pop();

  let bestMonth: MonthReturn | null = null;
  let worstMonth: MonthReturn | null = null;
  for (let i = 1; i < monthEnds.length; i += 1) {
    const previous = monthEnds[i - 1];
    const current = monthEnds[i];
    if (!previous || !current) continue;
    const value = current.value / previous.value - 1;
    if (!bestMonth || value > bestMonth.value) bestMonth = { month: current.month, value };
    if (!worstMonth || value < worstMonth.value) worstMonth = { month: current.month, value };
  }
  return { bestMonth, worstMonth };
}
