import { describe, expect, it } from 'vitest';
import type { ComparisonSeries } from '@stock-compare/core/comparison-api';
import { axisLabel, plotSeries, valueFormatter } from './chart-mode.ts';
import { yAxis } from './chart-geometry.ts';
import { buildTableRows } from './table.ts';

describe('chart modes', () => {
  const series = [
    {
      points: [
        { date: '2024-01-02', value: 100, close: 40 },
        { date: '2024-01-03', value: 95, close: 19 },
      ],
    },
  ] as ComparisonSeries[];
  it('shows closes separately from adjusted performance and uses the same numbers in the table', () => {
    for (const [mode, expected] of [
      ['price', [40, 19]],
      ['growth', [10000, 9500]],
      ['return', [100, 95]],
    ] as const) {
      expect(buildTableRows(plotSeries(series, mode)).map((r) => r.cells[0]?.value)).toEqual(
        expected,
      );
    }
    expect(valueFormatter('return', 'USD')(95)).toBe('−5.0%');
    expect(valueFormatter('return', 'USD')(112159.6)).toBe('+112,059.6%');
    expect(valueFormatter('price', 'USD')(19)).toBe('$19.00');
    expect(valueFormatter('growth', 'EUR')(9500)).toBe('€9,500.00');
  });
  it('labels positive log coordinates as returns and avoids a 100 floor on small prices', () => {
    expect(yAxis(50, 112160, 'linear').ticks[0]?.value).toBe(100);
    expect(axisLabel(100, 'return')).toBe('0%');
    expect(axisLabel(10, 'return')).toBe('-90%');
    expect(axisLabel(10000000, 'growth')).toBe('10M');
    expect(yAxis(1, 2, 'linear', null).domain[1]).toBeLessThan(10);
    expect(yAxis(1, 2, 'log', null).domain).toEqual([1, 10]);
  });
});
