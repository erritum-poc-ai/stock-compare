import { hasMissingSession, lastSessionOnOrBefore, type SessionCalendar } from './calendar.ts';
import type {
  ChartPoint,
  ComparisonRequest,
  ComparisonResponse,
  ComparisonSeries,
  ComparisonWarning,
} from './comparison-api.ts';
import { addDays, type CivilDate, civilDate, daysBetween } from './dates.ts';
import { createRateLookup, type ReferenceRate } from './fx.ts';
import type { Listing } from './listings-api.ts';
import { computeMetrics } from './metrics.ts';

/** A provider-adjusted close in the listing's quote currency (USD). */
export interface AdjustedClose {
  date: CivilDate;
  adjClose: number;
  /** Closing price adjusted only for splits through the requested end date. */
  close?: number;
}

export interface ComparisonInput {
  listing: Listing;
  observations: readonly AdjustedClose[];
}

export type ComparisonResult = Pick<
  ComparisonResponse,
  'version' | 'request' | 'basis' | 'window' | 'series' | 'warnings'
>;

interface Converted {
  date: CivilDate;
  value: number;
  close?: number | undefined;
  fxFixDate?: CivilDate;
}

/**
 * Builds a comparison per ADRs 0003–0005: converts to the base currency, finds
 * the common window, indexes each series to 100 at its anchor, flags gaps and
 * computes metrics up to the common end. Pure and deterministic.
 *
 * @param inputs one entry per requested listing, in request order.
 * @param rates Reference rates covering the range; required unless the base is USD.
 */
export function buildComparison(
  request: ComparisonRequest,
  inputs: readonly ComparisonInput[],
  calendar: SessionCalendar,
  rates: readonly ReferenceRate[] = [],
): ComparisonResult {
  const warnings: ComparisonWarning[] = [];
  const converted = inputs.map((input) => convertSeries(input, request, rates, warnings));

  const basis = {
    currency: request.currency,
    kind: request.currency === 'USD' ? ('as_traded' as const) : ('converted' as const),
    indexBase: 100 as const,
    label: request.currency === 'USD' ? 'USD (as traded)' : `Converted to ${request.currency}`,
  };
  const base = { version: 1 as const, request, basis, warnings };

  const window = commonWindow(request, inputs, converted, warnings);
  if (!window) {
    return {
      ...base,
      window: null,
      series: inputs.map((input, i) => emptySeries(input.listing, converted[i] ?? [])),
    };
  }

  const overlapDates =
    request.mode === 'common-overlap' ? sharedDates(converted, window) : undefined;

  const series = inputs.map((input, i) =>
    buildSeries(input.listing, converted[i] ?? [], window, overlapDates, calendar, warnings),
  );
  return { ...base, window, series };
}

function convertSeries(
  input: ComparisonInput,
  request: ComparisonRequest,
  rates: readonly ReferenceRate[],
  warnings: ComparisonWarning[],
): Converted[] {
  const listingId = input.listing.id;
  const inRange = [...input.observations]
    .filter((o) => o.date >= request.from && o.date <= request.to)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  if (request.currency === 'USD') {
    return inRange.map((o) => ({ date: o.date, value: o.adjClose, close: o.close }));
  }

  const lookup = createRateLookup(input.listing.quoteCurrency, request.currency, rates);
  const result: Converted[] = [];
  let carried = 0;
  let missing = 0;
  for (const o of inRange) {
    const rate = lookup(o.date);
    if (!rate) {
      missing += 1;
      continue;
    }
    if (rate.carried) carried += 1;
    result.push({
      date: o.date,
      value: o.adjClose * rate.rate,
      close: o.close === undefined ? undefined : o.close * rate.rate,
      fxFixDate: rate.fixDate,
    });
  }
  if (carried > 0) warnings.push({ code: 'fx_rate_carried', listingId, count: carried });
  if (missing > 0) warnings.push({ code: 'fx_rate_missing', listingId, count: missing });
  return result;
}

function commonWindow(
  request: ComparisonRequest,
  inputs: readonly ComparisonInput[],
  converted: readonly Converted[][],
  warnings: ComparisonWarning[],
): ComparisonResponse['window'] {
  let commonStart = request.from;
  let commonEnd = request.to;
  let latestStarter: Listing | undefined;
  let empty = false;

  inputs.forEach((input, i) => {
    const series = converted[i] ?? [];
    const first = series[0];
    const last = series.at(-1);
    if (!first || !last) {
      warnings.push({ code: 'no_observations', listingId: input.listing.id });
      warnings.push({ code: 'empty_common_window', listingId: input.listing.id });
      empty = true;
      return;
    }
    if (!latestStarter || first.date > commonStart) {
      latestStarter = input.listing;
      commonStart = first.date;
    }
    if (last.date < commonEnd) commonEnd = last.date;
  });
  if (empty) return null;

  // Every series starts on or before its own end, so an empty window means the
  // latest-starting listing begins after another one ends.
  if (commonStart > commonEnd) {
    warnings.push({ code: 'empty_common_window', listingId: latestStarter?.id });
    return null;
  }
  return { commonStart, commonEnd };
}

function sharedDates(
  converted: readonly Converted[][],
  window: NonNullable<ComparisonResponse['window']>,
): Set<CivilDate> {
  const [first, ...rest] = converted.map(
    (series) =>
      new Set(
        series
          .filter((p) => p.date >= window.commonStart && p.date <= window.commonEnd)
          .map((p) => p.date),
      ),
  );
  if (!first) return new Set();
  return new Set([...first].filter((date) => rest.every((set) => set.has(date))));
}

function buildSeries(
  listing: Listing,
  converted: readonly Converted[],
  window: NonNullable<ComparisonResponse['window']>,
  overlapDates: Set<CivilDate> | undefined,
  calendar: SessionCalendar,
  warnings: ComparisonWarning[],
): ComparisonSeries {
  const listingId = listing.id;
  let kept = converted.filter((p) => p.date >= window.commonStart);
  if (overlapDates) {
    const before = kept.length;
    kept = kept.filter((p) => overlapDates.has(p.date));
    const dropped = before - kept.length;
    if (dropped > 0)
      warnings.push({ code: 'overlap_dropped_observations', listingId, count: dropped });
  }

  const anchor = kept[0];
  if (!anchor) return emptySeries(listing, converted);

  let gaps = 0;
  let unverified = false;
  const points: ChartPoint[] = kept.map((p, i) => {
    const previous = kept[i - 1];
    let gapBefore = false;
    if (previous) {
      const missing = hasMissingSession(calendar, previous.date, p.date);
      if (missing === undefined) unverified = true;
      gapBefore = missing === true;
    }
    if (gapBefore) gaps += 1;
    return {
      date: p.date,
      value: (100 * p.value) / anchor.value,
      ...(p.close === undefined ? {} : { close: p.close }),
      gapBefore,
      afterCommonEnd: p.date > window.commonEnd,
      ...(p.fxFixDate ? { fxFixDate: p.fxFixDate } : {}),
    };
  });

  const anchorOffsetDays = daysBetween(window.commonStart, anchor.date);
  if (anchorOffsetDays > 0) warnings.push({ code: 'anchor_after_common_start', listingId });
  if (points.some((p) => p.afterCommonEnd))
    warnings.push({ code: 'extends_beyond_common_end', listingId });
  if (gaps > 0) warnings.push({ code: 'data_gaps', listingId, count: gaps });
  if (unverified) warnings.push({ code: 'calendar_unverified', listingId });

  const inWindow = points.filter((p) => !p.afterCommonEnd);
  const end = inWindow.at(-1);
  const metrics = end
    ? computeMetrics(
        inWindow.map((p) => ({ date: p.date, value: p.value, gapBefore: p.gapBefore })),
        closesMonth(calendar, end.date),
      )
    : undefined;

  return {
    listing,
    coverage: {
      firstDate: converted[0]?.date ?? null,
      lastDate: converted.at(-1)?.date ?? null,
      observations: points.length,
      gaps,
      anchorDate: anchor.date,
      anchorOffsetDays,
    },
    points,
    metrics: metrics ?? null,
  };
}

function emptySeries(listing: Listing, converted: readonly Converted[]): ComparisonSeries {
  return {
    listing,
    coverage: {
      firstDate: converted[0]?.date ?? null,
      lastDate: converted.at(-1)?.date ?? null,
      observations: 0,
      gaps: 0,
      anchorDate: null,
      anchorOffsetDays: 0,
    },
    points: [],
    metrics: null,
  };
}

/** Whether `date` is the last session of its calendar month. */
function closesMonth(calendar: SessionCalendar, date: CivilDate): boolean {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const monthEnd = addDays(civilDate(year, month + 1, 1), -1);
  return lastSessionOnOrBefore(calendar, monthEnd) === date;
}

/** Dates suitable for rebasing every series to a common starting investment. */
export function sharedSessions(series: readonly ComparisonSeries[]): CivilDate[] {
  const [first, ...others] = series;
  if (!first) return [];
  const sets = others.map(
    (s) => new Set(s.points.filter((p) => !p.afterCommonEnd).map((p) => p.date)),
  );
  return first.points
    .filter((p) => !p.afterCommonEnd && sets.every((days) => days.has(p.date)))
    .map((p) => p.date);
}

/** Reuse converted observations, preserving historical split and currency adjustments. */
export function focusComparison(
  source: ComparisonResponse,
  from: CivilDate,
  to: CivilDate,
  calendar: SessionCalendar,
): ComparisonResponse {
  const window = { commonStart: from, commonEnd: to };
  const warnings: ComparisonWarning[] = [];
  const series = source.series.map((s) => {
    const points = s.points.filter((p) => p.date >= from && p.date <= to && !p.afterCommonEnd);
    if (from >= to || points[0]?.date !== from || points.at(-1)?.date !== to)
      throw new RangeError('Choose two shared trading dates');
    const carried = points.filter((p) => p.fxFixDate && p.fxFixDate !== p.date).length;
    if (carried)
      warnings.push({ code: 'fx_rate_carried', listingId: s.listing.id, count: carried });
    return buildSeries(s.listing, points, window, undefined, calendar, warnings);
  });
  return { ...source, request: { ...source.request, from, to }, series, window, warnings };
}

/** Additive contributions to holding-period return in the selected currency. */
export function returnBreakdown(series: ComparisonSeries) {
  const m = series.metrics;
  if (!m || m.totalReturn === null) return null;
  const first = series.points.find((p) => p.date === m.startDate)?.close;
  const last = series.points.find((p) => p.date === m.endDate)?.close;
  if (!first || !last) return null;
  const price = last / first - 1;
  const dividends = m.totalReturn - price;
  return { price, dividends: Math.abs(dividends) < 1e-12 ? 0 : dividends, total: m.totalReturn };
}
