// Synthetic, hand-written cases for tests only. Not market data.
import type { ChartPoint, ComparisonSeries } from '@stock-compare/core/comparison-api';
import { describe, expect, it } from 'vitest';
import {
  commonOverlapStart,
  createScales,
  downsample,
  linePath,
  nearestDateIndex,
  yAxis,
} from './chart-geometry.ts';
import { formatDate, formatPercent, presetStart } from './format.ts';
import { buildTableRows } from './table.ts';
import { parseShareState, toShareParams } from './url-state.ts';

const point = (date: string, value: number, extra: Partial<ChartPoint> = {}): ChartPoint => ({
  date,
  value,
  gapBefore: false,
  afterCommonEnd: false,
  ...extra,
});

describe('share state', () => {
  it('round-trips a request and rejects unknown or invalid parameters', () => {
    const parsed = parseShareState({
      v: '1',
      ids: 'XNAS:NVDA,XNYS:TSM',
      from: '2024-01-01',
      to: '2024-06-28',
      mode: 'common-overlap',
      ccy: 'EUR',
    });
    expect(parsed.kind).toBe('valid');
    if (parsed.kind !== 'valid') return;
    expect(toShareParams(parsed.request)).toMatchObject({ ids: 'XNAS:NVDA,XNYS:TSM', ccy: 'EUR' });
    expect(parseShareState({})).toEqual({ kind: 'empty' });
    expect(
      parseShareState({ v: '1', ids: 'XNAS:NVDA', from: '2024', to: 'x', extra: '1' }),
    ).toEqual({
      kind: 'invalid',
      fields: expect.arrayContaining(['extra', 'from', 'to']) as string[],
    });
  });
});

describe('format', () => {
  it('formats percentages, civil dates and range presets', () => {
    expect(formatPercent(0.1234)).toBe('+12.3%');
    expect(formatPercent(-0.05)).toBe('−5.0%');
    expect(formatPercent(null)).toBe('—');
    expect(formatDate('2026-12-05')).toBe('5 Dec 2026');
    expect(presetStart('5Y', '2026-12-15')).toBe('2021-12-15');
    expect(presetStart('1Y', '2024-02-29')).toBe('2023-03-01');
    expect(presetStart('YTD', '2026-12-15')).toBe('2026-01-01');
  });
});

describe('chart geometry', () => {
  it('keeps zero and 100 on the linear axis and 100 on the log axis', () => {
    const linear = yAxis(80, 340, 'linear');
    expect(linear.domain[0]).toBe(0);
    expect(linear.domain[1]).toBeGreaterThanOrEqual(340);
    expect(linear.ticks.map((t) => t.value)).toContain(100);
    const log = yAxis(120, 900, 'log');
    expect(log.domain).toEqual([100, 1000]);
  });

  it('breaks lines at gaps and draws the tail separately', () => {
    const points = [
      point('2024-01-02', 100),
      point('2024-01-03', 101),
      point('2024-01-05', 102, { gapBefore: true }),
      point('2024-01-08', 103, { afterCommonEnd: true }),
    ];
    const frame = { width: 100, height: 100, left: 0, right: 0, top: 0, bottom: 0 };
    const scales = createScales(
      frame,
      [Date.parse('2024-01-02'), Date.parse('2024-01-08')],
      [0, 200],
      'linear',
    );
    expect(linePath(points, scales, false).match(/M/g)).toHaveLength(2);
    expect(linePath(points, scales, true).startsWith('M')).toBe(true);
    expect(linePath(points, scales, true).match(/L/g)).toHaveLength(1);
  });

  it('downsamples while keeping extremes, ends and gap boundaries', () => {
    const points = Array.from({ length: 1000 }, (_, i) =>
      point(
        new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10),
        100 + (i === 500 ? 50 : 0),
        {
          gapBefore: i === 700,
        },
      ),
    );
    const kept = downsample(points, 100);
    expect(kept.length).toBeLessThan(200);
    expect(kept[0]).toBe(points[0]);
    expect(kept.at(-1)).toBe(points[999]);
    expect(kept).toContain(points[500]);
    expect(kept).toContain(points[700]);
    expect(kept).toContain(points[699]);
  });
  it('finds the nearest observation index and latest common start date', () => {
    const times = [100, 200, 400, 800];
    expect(nearestDateIndex([], 100)).toBe(-1);
    expect(nearestDateIndex(times, 50)).toBe(0);
    expect(nearestDateIndex(times, 140)).toBe(0);
    expect(nearestDateIndex(times, 160)).toBe(1);
    expect(nearestDateIndex(times, 650)).toBe(3);
    expect(nearestDateIndex(times, 1000)).toBe(3);

    expect(commonOverlapStart([])).toBeUndefined();
    expect(commonOverlapStart(['2020-01-02', null])).toBeUndefined();
    expect(commonOverlapStart(['2015-03-01', '2024-06-15', '2020-01-02'])).toBe('2024-06-15');
  });
});

describe('table rows', () => {
  it('aligns series by date and explains empty cells', () => {
    const series = [
      { points: [point('2024-01-02', 100), point('2024-01-03', 101)] },
      { points: [point('2024-01-03', 100)] },
    ] as ComparisonSeries[];
    const rows = buildTableRows(series);
    expect(rows.map((r) => r.date)).toEqual(['2024-01-02', '2024-01-03']);
    expect(rows[0]?.cells[1]).toMatchObject({ value: null, reason: 'before_anchor' });
    expect(rows[1]?.cells.map((c) => c.value)).toEqual([101, 100]);
  });
});
