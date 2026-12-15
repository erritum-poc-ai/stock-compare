import { describe, expect, it } from 'vitest';
import { addDays } from './dates.ts';
import { computeMetrics, type MetricPoint } from './metrics.ts';

const point = (date: string, value: number, gapBefore = false): MetricPoint => ({
  date,
  value,
  gapBefore,
});

describe('series metrics (ADR 0004)', () => {
  it('returns nothing for an empty series and no metrics for one point', () => {
    expect(computeMetrics([], true)).toBeUndefined();
    const one = computeMetrics([point('2024-01-02', 100)], true);
    expect(one).toMatchObject({
      observations: 1,
      totalReturn: null,
      cagr: null,
      volatility: null,
      maxDrawdown: null,
      bestSession: null,
    });
  });

  it('gives only total return for two points under a year apart', () => {
    const two = computeMetrics([point('2024-01-02', 100), point('2024-01-03', 110)], false);
    expect(two?.totalReturn).toBeCloseTo(0.1, 12);
    expect(two?.cagr).toBeNull();
    expect(two?.volatility).toBeNull();
  });

  it('annualizes growth over calendar days', () => {
    // 100 → 121 over 2 × 365.25 days (731 calendar days here) is ~10% a year.
    const metrics = computeMetrics([point('2020-01-01', 100), point('2022-01-01', 121)], true);
    expect(metrics?.cagr).toBeCloseTo(1.21 ** (365.25 / 731) - 1, 12);
  });

  it('computes drawdown with its peak and trough dates', () => {
    const metrics = computeMetrics(
      [
        point('2024-01-02', 100),
        point('2024-01-03', 120),
        point('2024-01-04', 90),
        point('2024-01-05', 130),
        point('2024-01-08', 104),
      ],
      false,
    );
    expect(metrics?.maxDrawdown).toEqual({
      value: -0.25,
      peakDate: '2024-01-03',
      troughDate: '2024-01-04',
    });
    expect(metrics?.bestSession?.date).toBe('2024-01-05');
    expect(metrics?.worstSession).toEqual({ date: '2024-01-04', value: -0.25 });
  });

  it('computes annualized sample volatility of log returns', () => {
    // Alternating +1% / -1% sessions over 41 points spanning 40 calendar days.
    const points: MetricPoint[] = [];
    let value = 100;
    for (let i = 0; i <= 40; i += 1) {
      points.push(point(addDays('2024-01-01', i), value));
      value *= i % 2 === 0 ? 1.01 : 1 / 1.01;
    }
    const metrics = computeMetrics(points, false);
    const r = Math.log(1.01);
    // 40 returns alternating ±r: mean 0, sample variance 40 r² / 39.
    const expected = Math.sqrt((40 * r * r) / 39) * Math.sqrt(40 / (40 / 365.25));
    expect(metrics?.volatility).toBeCloseTo(expected, 10);
  });

  it('excludes returns that span a data gap from volatility and session extremes', () => {
    const metrics = computeMetrics(
      [point('2024-01-02', 100), point('2024-01-03', 101), point('2024-01-10', 150, true)],
      false,
    );
    expect(metrics?.excludedReturns).toBe(1);
    expect(metrics?.bestSession?.date).toBe('2024-01-03');
    expect(metrics?.bestSession?.value).toBeCloseTo(0.01, 12);
    // Endpoint metrics still use the observed endpoints.
    expect(metrics?.totalReturn).toBeCloseTo(0.5, 12);
  });

  it('uses only complete calendar months', () => {
    const series = [
      point('2024-01-15', 100),
      point('2024-01-31', 110),
      point('2024-02-29', 99),
      point('2024-03-28', 118.8),
      point('2024-04-10', 200),
    ];
    const metrics = computeMetrics(series, false);
    // January is only a base, April is partial: February −10% and March +20%.
    expect(metrics?.worstMonth?.month).toBe('2024-02');
    expect(metrics?.worstMonth?.value).toBeCloseTo(-0.1, 12);
    expect(metrics?.bestMonth?.month).toBe('2024-03');
    expect(metrics?.bestMonth?.value).toBeCloseTo(0.2, 12);
  });
});
