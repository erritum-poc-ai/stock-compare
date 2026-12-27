import { civilDateSchema } from '@stock-compare/core/dates';
export type Selection = { left: number; right: number };
export type RangeAction = 'in' | 'out' | 'earlier' | 'later';

export function chooseRange(dates: readonly string[], from: string, to: string): Selection | null {
  if (
    !civilDateSchema.safeParse(from).success ||
    !civilDateSchema.safeParse(to).success ||
    !dates.length ||
    from < (dates[0] ?? '') ||
    to > (dates.at(-1) ?? '')
  )
    return null;
  const left = dates.findIndex((d) => d >= from);
  const right = dates.findLastIndex((d) => d <= to);
  return left >= 0 && right > left ? { left, right } : null;
}

// Zoom into the latest half. Pan by half a window without changing its size.
export function moveRange(
  { left, right }: Selection,
  count: number,
  action: RangeAction,
): Selection {
  const length = right - left + 1;
  const size =
    action === 'in'
      ? Math.max(2, Math.ceil(length / 2))
      : action === 'out'
        ? Math.min(count, length * 2)
        : length;
  const shift = action === 'earlier' ? -1 : action === 'later' ? 1 : 0;
  const end = Math.min(count - 1, Math.max(size - 1, right + shift * Math.floor(length / 2)));
  return { left: end - size + 1, right: end };
}
