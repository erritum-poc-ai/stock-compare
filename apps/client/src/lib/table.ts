import type { ComparisonSeries } from '@stock-compare/core/comparison-api';
import type { CivilDate } from '@stock-compare/core/dates';

export type CellReason = 'observed' | 'no_observation' | 'before_anchor' | 'after_last';

export interface TableCell {
  value: number | null;
  reason: CellReason;
  gapBefore: boolean;
  afterCommonEnd: boolean;
}

export interface TableRow {
  date: CivilDate;
  cells: TableCell[];
}

/**
 * One row per date that any series plots, in ascending date order, with a cell
 * per series. Built from the same points as the chart so the two cannot drift.
 */
export function buildTableRows(series: readonly ComparisonSeries[]): TableRow[] {
  const dates = new Set<CivilDate>();
  for (const s of series) for (const p of s.points) dates.add(p.date);
  const lookups = series.map((s) => new Map(s.points.map((p) => [p.date, p])));

  return [...dates].sort().map((date) => ({
    date,
    cells: series.map((s, i) => {
      const point = lookups[i]?.get(date);
      if (point) {
        return {
          value: point.value,
          reason: 'observed',
          gapBefore: point.gapBefore,
          afterCommonEnd: point.afterCommonEnd,
        };
      }
      const first = s.points[0]?.date;
      const last = s.points.at(-1)?.date;
      const reason: CellReason =
        first && date < first
          ? 'before_anchor'
          : last && date > last
            ? 'after_last'
            : 'no_observation';
      return { value: null, reason, gapBefore: false, afterCommonEnd: false };
    }),
  }));
}

export const cellReasonLabels: Record<Exclude<CellReason, 'observed'>, string> = {
  no_observation: 'No observation',
  before_anchor: 'Before series start',
  after_last: 'After series end',
};
