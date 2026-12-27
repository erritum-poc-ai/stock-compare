import type { ChartPoint } from '@stock-compare/core/comparison-api';
import type { CivilDate } from '@stock-compare/core/dates';

export type YScale = 'linear' | 'log';

export interface Frame {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Tick {
  value: number;
  label: string;
}

const dayMs = 86_400_000;
export const dateMs = (date: CivilDate) => Date.parse(`${date}T00:00:00Z`);

/**
 * Keeps at most about `target` points by bucketing and retaining each bucket's
 * first, lowest, highest and last points, so extremes and the line's shape
 * survive. Points that start a new segment (after a gap or at the common end)
 * are always kept, with their predecessor, so breaks stay where they are.
 */
export function downsample(points: readonly ChartPoint[], target: number): ChartPoint[] {
  if (points.length <= target) return [...points];
  const bucket = Math.ceil(points.length / Math.max(1, Math.floor(target / 4)));
  const keep = new Set<number>([0, points.length - 1]);
  for (let start = 0; start < points.length; start += bucket) {
    const end = Math.min(points.length, start + bucket);
    let low = start;
    let high = start;
    for (let i = start; i < end; i += 1) {
      const value = points[i]?.value ?? 0;
      if (value < (points[low]?.value ?? 0)) low = i;
      if (value > (points[high]?.value ?? 0)) high = i;
    }
    keep
      .add(start)
      .add(low)
      .add(high)
      .add(end - 1);
  }
  points.forEach((point, i) => {
    const previous = points[i - 1];
    if (point.gapBefore || (previous && previous.afterCommonEnd !== point.afterCommonEnd)) {
      keep.add(i).add(i - 1);
    }
  });
  return [...keep]
    .filter((i) => i >= 0)
    .sort((a, b) => a - b)
    .flatMap((i) => (points[i] ? [points[i]] : []));
}

/** "Nice" round step near `rough`: 1, 2 or 5 times a power of ten. */
function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));
  const fraction = rough / power;
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power;
}

/**
 * Y-axis domain and ticks. Prices have no fixed baseline. Return and investment
 * charts include their starting value on both linear and log scales.
 */
export function yAxis(
  min: number,
  max: number,
  scale: YScale,
  base: number | null = 100,
  fit = false,
): { domain: [number, number]; ticks: Tick[] } {
  const label = (v: number) => (v >= 10_000 ? `${v / 1000}k` : String(Math.round(v * 100) / 100));
  if (scale === 'log') {
    const low = 10 ** Math.floor(Math.log10(Math.min(min, base ?? min)));
    const high = Math.max(low * 10, 10 ** Math.ceil(Math.log10(Math.max(max, base ?? max))));
    const ticks: Tick[] = [];
    for (let v = low; v <= high * 1.0001; v *= 10) ticks.push({ value: v, label: label(v) });
    if (high / low <= 100) {
      for (const v of [2, 5].flatMap((m) => ticks.map((t) => t.value * m))) {
        if (v > low && v < high) ticks.push({ value: v, label: label(v) });
      }
      ticks.sort((a, b) => a.value - b.value);
    }
    return { domain: [low, high], ticks };
  }
  if (fit && max > min) {
    const step = niceStep((max - min) / 5);
    const bottom = Math.floor(min / step);
    const top = Math.ceil(max / step);
    const ticks: Tick[] = [];
    for (let i = 0; i <= top - bottom && i <= 10; i++) {
      const value = Number(((bottom + i) * step).toPrecision(12));
      ticks.push({ value, label: label(value) });
    }
    return { domain: [bottom * step, top * step], ticks };
  }
  const top = Math.max(max, base ?? max);
  const step = niceStep(top / 5);
  const high = Math.ceil(top / step) * step;
  const ticks: Tick[] = [];
  for (let v = 0; v <= high + step / 2; v += step) ticks.push({ value: v, label: label(v) });
  // On multi-decade charts the starting value can be almost on top of zero.
  if (base !== null && base <= step / 2) {
    ticks[0] = { value: base, label: label(base) };
  }
  return { domain: [0, high], ticks };
}

/** Date ticks at year, quarter or month boundaries depending on the span. */
export function xTicks(first: CivilDate, last: CivilDate, maxTicks: number): Tick[] {
  const spanDays = (dateMs(last) - dateMs(first)) / dayMs;
  const firstYear = Number(first.slice(0, 4));
  const lastYear = Number(last.slice(0, 4));
  const ticks: Tick[] = [];
  if (spanDays > 3 * 365) {
    const step = Math.max(1, Math.ceil((lastYear - firstYear + 1) / maxTicks));
    for (let y = firstYear + 1; y <= lastYear; y += step) {
      ticks.push({ value: Date.UTC(y, 0, 1), label: String(y) });
    }
    return ticks;
  }
  const months = spanDays > 365 ? 3 : spanDays > 120 ? 1 : 0;
  if (months === 0) {
    const step = Math.max(7, Math.ceil(spanDays / maxTicks));
    for (let t = dateMs(first); t <= dateMs(last); t += step * dayMs) {
      const iso = new Date(t).toISOString();
      ticks.push({ value: t, label: `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}` });
    }
    return ticks;
  }
  const names = [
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
  const total = (lastYear - firstYear) * 12 + Number(last.slice(5, 7)) - Number(first.slice(5, 7));
  const step = Math.max(months, Math.ceil(total / maxTicks / months) * months);
  for (let i = 1; i <= total; i += 1) {
    const monthIndex = Number(first.slice(5, 7)) - 1 + i;
    if (monthIndex % step !== 0) continue;
    const y = firstYear + Math.floor(monthIndex / 12);
    const m = monthIndex % 12;
    ticks.push({ value: Date.UTC(y, m, 1), label: m === 0 ? String(y) : (names[m] ?? '') });
  }
  return ticks;
}

export interface Scales {
  x: (ms: number) => number;
  y: (value: number) => number;
}

export function createScales(
  frame: Frame,
  xDomain: [number, number],
  yDomain: [number, number],
  scale: YScale,
): Scales {
  const plotWidth = frame.width - frame.left - frame.right;
  const plotHeight = frame.height - frame.top - frame.bottom;
  const [x0, x1] = xDomain;
  const t = scale === 'log' ? Math.log : (v: number) => v;
  const [y0, y1] = [t(yDomain[0]), t(yDomain[1])];
  return {
    x: (ms) => frame.left + (x1 === x0 ? plotWidth / 2 : ((ms - x0) / (x1 - x0)) * plotWidth),
    y: (value) => frame.top + plotHeight - ((t(value) - y0) / (y1 - y0 || 1)) * plotHeight,
  };
}

/**
 * Binary-search the nearest index in an ascending sorted list of epoch-ms
 * timestamps. Returns -1 when the array is empty.
 */
export function nearestDateIndex(times: readonly number[], targetMs: number): number {
  if (times.length === 0) return -1;
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((times[mid] ?? 0) < targetMs) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return 0;
  const prev = times[lo - 1] ?? 0;
  const curr = times[lo] ?? 0;
  return Math.abs(targetMs - prev) <= Math.abs(curr - targetMs) ? lo - 1 : lo;
}

/**
 * Greatest (latest) `firstDate` across all series that have coverage, or
 * `undefined` if any series is missing coverage metadata.
 */
export function commonOverlapStart(
  firstDates: readonly (CivilDate | null | undefined)[],
): CivilDate | undefined {
  if (firstDates.length === 0) return undefined;
  let latest: CivilDate | undefined;
  for (const d of firstDates) {
    if (!d) return undefined;
    if (!latest || d > latest) latest = d;
  }
  return latest;
}

/** SVG path data for one series. A missing session breaks the line (`M` move);
 * `afterCommonEnd` selects the part beyond the comparable window.
 */
export function linePath(
  points: readonly ChartPoint[],
  scales: Scales,
  afterCommonEnd: boolean,
): string {
  let d = '';
  let previous: ChartPoint | undefined;
  for (const point of points) {
    const include = point.afterCommonEnd === afterCommonEnd;
    // The tail starts from the last in-window point so the line stays continuous.
    const joinsTail =
      afterCommonEnd && previous && !previous.afterCommonEnd && point.afterCommonEnd;
    if (include) {
      const x = scales.x(dateMs(point.date)).toFixed(1);
      const y = scales.y(point.value).toFixed(1);
      if (joinsTail && previous && !point.gapBefore) {
        d += `M${scales.x(dateMs(previous.date)).toFixed(1)},${scales.y(previous.value).toFixed(1)}L${x},${y}`;
      } else {
        const move = !previous || point.gapBefore || previous.afterCommonEnd !== afterCommonEnd;
        d += `${move ? 'M' : 'L'}${x},${y}`;
      }
    }
    previous = point;
  }
  return d;
}
