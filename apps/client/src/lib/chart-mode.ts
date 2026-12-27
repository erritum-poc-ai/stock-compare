import type { ComparisonSeries } from '@stock-compare/core/comparison-api';
import { formatPercent } from './format';

export const modes = {
  price: 'Share price',
  return: 'Total return',
  growth: 'Investment growth',
} as const;
export type ChartMode = keyof typeof modes;
export const principal = 10_000;

// Retain positive index coordinates for returns so losses also work on log scales.
export function plotSeries(series: ComparisonSeries[], mode: ChartMode) {
  if (mode === 'return') return series;
  return series.map((s) => ({
    ...s,
    points: s.points.map((p) => {
      const value = mode === 'price' ? p.close : principal * (p.value / 100);
      if (value === undefined) throw new Error('Missing closing price');
      return { ...p, value };
    }),
  }));
}

export function valueFormatter(mode: ChartMode, currency: string) {
  if (mode === 'return') return (value: number) => formatPercent(value / 100 - 1);
  const money = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return (value: number) => money.format(value);
}

export function axisLabel(value: number, mode: ChartMode) {
  const n = mode === 'return' ? value - 100 : value;
  const compact =
    Math.abs(n) >= 1e6
      ? Number((n / 1e6).toPrecision(4)) + 'M'
      : Math.abs(n) >= 10000
        ? Number((n / 1000).toPrecision(4)) + 'k'
        : String(Number(n.toPrecision(6)));
  return mode === 'return' ? compact + '%' : compact;
}
