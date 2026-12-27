// Synthetic, hand-written protocol cases for tests only. Not market data.
import { describe, expect, it } from 'vitest';
import { usEquityCalendar } from './calendar.ts';
import {
  type AdjustedClose,
  buildComparison,
  focusComparison,
  sharedSessions,
  returnBreakdown,
} from './comparison.ts';
import { comparisonRequestSchema, comparisonResponseSchema } from './comparison-api.ts';
import { addDays } from './dates.ts';
import { createRateLookup } from './fx.ts';
import type { Listing } from './listings-api.ts';

function listing(symbol: string): Listing {
  return {
    id: `XNAS:${symbol}`,
    symbol,
    name: `Test issuer ${symbol}`,
    exchange: 'XNAS',
    exchangeName: 'Nasdaq',
    instrumentType: 'common_stock',
    quoteCurrency: 'USD',
    calendar: { id: usEquityCalendar.id, version: usEquityCalendar.version },
    evidence: {
      source: 'sec_edgar',
      cik: '1',
      form: '10-K',
      filedOn: '2026-01-01',
      securityTitle: 'Common Stock',
      url: 'https://www.sec.gov/',
    },
  };
}

/** Sessions from `from` to `to`, valued by `value(i)` for the i-th session. */
function sessions(from: string, to: string, value: (i: number) => number): AdjustedClose[] {
  const out: AdjustedClose[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (usEquityCalendar.isSession(d)) out.push({ date: d, adjClose: value(out.length) });
  }
  return out;
}

const request = (body: object) =>
  comparisonRequestSchema.parse({ from: '2024-01-01', to: '2024-12-31', ...body });

describe('comparison request schema', () => {
  it('defaults the mode and currency and rejects bad input', () => {
    expect(request({ listingIds: ['XNAS:AAA'] })).toMatchObject({
      mode: 'common-start',
      currency: 'USD',
    });
    const bad = [
      { listingIds: [] },
      { listingIds: ['XNAS:AAA', 'XNAS:AAA'] },
      { listingIds: Array.from({ length: 11 }, (_, i) => `XNAS:A${i}`) },
      { listingIds: ['XLON:AAA'] },
      { listingIds: ['XNAS:AAA'], from: '2024-02-01', to: '2024-01-01' },
      { listingIds: ['XNAS:AAA'], extra: true },
    ];
    for (const body of bad) {
      expect(
        comparisonRequestSchema.safeParse({ from: '2024-01-01', to: '2024-12-31', ...body })
          .success,
      ).toBe(false);
    }
  });
});

describe('buildComparison', () => {
  const a = listing('AAA');
  const b = listing('BBB');
  it('keeps split-adjusted closing prices separate from total returns in USD and EUR', () => {
    const observations = [
      { date: '2024-01-02', adjClose: 20, close: 21 },
      { date: '2024-01-03', adjClose: 20, close: 20 },
    ];
    for (const currency of ['USD', 'EUR']) {
      const s = buildComparison(
        request({ listingIds: [a.id], currency }),
        [{ listing: a, observations }],
        usEquityCalendar,
        [{ currency: 'USD', date: '2024-01-02', unitsPerEuro: 1.25 }],
      ).series[0];
      expect(s?.points.map((p) => p.close)).toEqual(currency === 'USD' ? [21, 20] : [16.8, 16]);
      expect(s?.points.map((p) => p.value)).toEqual([100, 100]);
      expect(s?.metrics?.totalReturn).toBe(0);
    }
  });

  it('indexes each series to 100 at the common start and stops metrics at the common end', () => {
    const result = buildComparison(
      request({ listingIds: [a.id, b.id] }),
      [
        { listing: a, observations: sessions('2024-01-02', '2024-12-31', (i) => 50 + i) },
        { listing: b, observations: sessions('2024-03-01', '2024-11-29', (i) => 10 * 1.001 ** i) },
      ],
      usEquityCalendar,
    );

    expect(comparisonResponseSchema.omit({ provenance: true, budget: true }).parse(result)).toEqual(
      result,
    );
    expect(result.window).toEqual({ commonStart: '2024-03-01', commonEnd: '2024-11-29' });
    const [sa, sb] = result.series;
    expect(sa?.points[0]).toMatchObject({ date: '2024-03-01', value: 100, gapBefore: false });
    expect(sb?.points[0]?.value).toBe(100);
    expect(sa?.metrics?.endDate).toBe('2024-11-29');
    expect(sa?.points.at(-1)).toMatchObject({ date: '2024-12-31', afterCommonEnd: true });
    expect(result.warnings).toContainEqual({ code: 'extends_beyond_common_end', listingId: a.id });
    expect(result.basis.label).toBe('USD (as traded)');
  });

  it('breaks the line on a missing session and records the gap', () => {
    const observations = sessions('2024-01-02', '2024-02-29', (i) => 100 + i).filter(
      (o) => o.date !== '2024-01-17',
    );
    const result = buildComparison(
      request({ listingIds: [a.id] }),
      [{ listing: a, observations }],
      usEquityCalendar,
    );
    const series = result.series[0];
    expect(series?.points.find((p) => p.date === '2024-01-18')?.gapBefore).toBe(true);
    // The holiday on 2024-01-15 is a closed session, not a gap.
    expect(series?.points.find((p) => p.date === '2024-01-16')?.gapBefore).toBe(false);
    expect(series?.coverage.gaps).toBe(1);
    expect(series?.metrics?.excludedReturns).toBe(1);
    expect(result.warnings).toContainEqual({ code: 'data_gaps', listingId: a.id, count: 1 });
  });

  it('keeps only shared dates in common-overlap mode', () => {
    const full = sessions('2024-01-02', '2024-03-28', (i) => 100 + i);
    const result = buildComparison(
      request({ listingIds: [a.id, b.id], mode: 'common-overlap' }),
      [
        { listing: a, observations: full },
        { listing: b, observations: full.filter((o) => o.date !== '2024-02-07') },
      ],
      usEquityCalendar,
    );
    expect(result.series[0]?.points.some((p) => p.date === '2024-02-07')).toBe(false);
    expect(result.warnings).toContainEqual({
      code: 'overlap_dropped_observations',
      listingId: a.id,
      count: 1,
    });
  });

  it('names the listing that empties the common window', () => {
    const result = buildComparison(
      request({ listingIds: [a.id, b.id] }),
      [
        { listing: a, observations: sessions('2024-01-02', '2024-03-28', () => 1) },
        { listing: b, observations: sessions('2024-06-03', '2024-06-28', () => 1) },
      ],
      usEquityCalendar,
    );
    expect(result.window).toBeNull();
    expect(result.warnings).toContainEqual({ code: 'empty_common_window', listingId: b.id });
    expect(result.series.every((s) => s.points.length === 0)).toBe(true);
  });

  it('reports a listing with no observations', () => {
    const result = buildComparison(
      request({ listingIds: [a.id] }),
      [{ listing: a, observations: [] }],
      usEquityCalendar,
    );
    expect(result.window).toBeNull();
    expect(result.warnings).toContainEqual({ code: 'no_observations', listingId: a.id });
  });

  it('converts with ECB cross rates, carries recent fixes and drops stale ones', () => {
    const observations = [
      { date: '2024-01-02', adjClose: 100 },
      { date: '2024-01-03', adjClose: 110 },
      { date: '2024-01-12', adjClose: 120 },
    ];
    // USD per EUR and GBP per EUR; no fix on 2024-01-03 or within 4 days of 2024-01-12.
    const rates = [
      { currency: 'USD', date: '2024-01-02', unitsPerEuro: 1.1 },
      { currency: 'GBP', date: '2024-01-02', unitsPerEuro: 0.88 },
      { currency: 'USD', date: '2024-01-05', unitsPerEuro: 1.1 },
      { currency: 'GBP', date: '2024-01-05', unitsPerEuro: 0.88 },
    ];
    const result = buildComparison(
      request({ listingIds: [a.id], currency: 'GBP' }),
      [{ listing: a, observations }],
      usEquityCalendar,
      rates,
    );
    const points = result.series[0]?.points ?? [];
    expect(points.map((p) => p.date)).toEqual(['2024-01-02', '2024-01-03']);
    expect(points[1]).toMatchObject({ fxFixDate: '2024-01-02' });
    expect(points[1]?.value).toBeCloseTo(110, 10);
    expect(result.basis).toMatchObject({ kind: 'converted', label: 'Converted to GBP' });
    expect(result.warnings).toContainEqual({ code: 'fx_rate_carried', listingId: a.id, count: 1 });
    expect(result.warnings).toContainEqual({ code: 'fx_rate_missing', listingId: a.id, count: 1 });
  });
});

describe('Historical return views', () => {
  it('bridges the later CNY handover without changing the AUD cutoff', () => {
    const rows = [
      { date: '2000-01-12', usdPerAud: 0.5, unitsPerAud: { CNY: 4 } },
      { date: '2000-01-13', currency: 'USD', unitsPerEuro: 1 },
      { date: '2000-01-13', currency: 'CNY', unitsPerEuro: 8.5 },
    ];
    const get = createRateLookup('USD', 'CNY', rows);
    expect(get('2000-01-12')?.rate).toBe(8);
    expect(get('2000-01-13')?.rate).toBe(8.5);
    expect(createRateLookup('USD', 'AUD', rows)('2000-01-12')).toBeUndefined();
  });

  it('uses a single RBA observation for both legs and preserves the carry limit', () => {
    const rates = [
      { date: '1990-01-02', usdPerAud: 0.75, unitsPerAud: { GBP: 0.45 } },
      { date: '1990-01-03', usdPerAud: 0.7 },
    ];
    const get = createRateLookup('USD', 'GBP', rates);
    expect(get('1990-01-03')?.rate).toBeCloseTo(0.6);
    expect(get('1990-01-06')?.fixDate).toBe('1990-01-02');
    expect(get('1990-01-07')).toBeUndefined();
    expect(createRateLookup('USD', 'JPY', rates)('1990-01-02')).toBeUndefined();
  });
  it('rebases focused results, splits price from distributions and leaves the original intact', () => {
    const a = listing('AAA');
    const result = {
      ...buildComparison(
        request({ listingIds: [a.id] }),
        [
          {
            listing: a,
            observations: [
              { date: '2024-01-02', close: 50, adjClose: 40 },
              { date: '2024-01-03', close: 100, adjClose: 90 },
              { date: '2024-01-04', close: 99, adjClose: 90 },
            ],
          },
        ],
        usEquityCalendar,
      ),
      budget: { hourRemaining: 1, dayRemaining: 2, resetsAt: null },
      provenance: [],
    };
    expect(sharedSessions(result.series)).toHaveLength(3);
    const focused = focusComparison(result, '2024-01-03', '2024-01-04', usEquityCalendar);
    expect(focused.series[0]?.points.map((p) => p.value)).toEqual([100, 100]);
    const parts = returnBreakdown(focused.series[0]);
    expect(parts?.price).toBeCloseTo(-0.01);
    expect(parts?.dividends).toBeCloseTo(0.01);
    expect(parts?.total).toBe(0);
    expect(result.series[0]?.points[2]?.value).toBe(225);
  });
});

describe('ECB rate lookup', () => {
  it('derives cross and EUR rates from units per euro', () => {
    const rates = [
      { currency: 'USD', date: '2024-01-02', unitsPerEuro: 1.25 },
      { currency: 'JPY', date: '2024-01-02', unitsPerEuro: 150 },
    ];
    expect(createRateLookup('USD', 'JPY', rates)('2024-01-02')?.rate).toBeCloseTo(120, 10);
    expect(createRateLookup('USD', 'EUR', rates)('2024-01-02')?.rate).toBeCloseTo(0.8, 12);
    expect(createRateLookup('USD', 'EUR', rates)('2024-01-07')).toBeUndefined();
    expect(createRateLookup('USD', 'EUR', rates)('2024-01-06')).toMatchObject({ carried: true });
  });
});
