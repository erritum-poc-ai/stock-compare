import { describe, it, expect } from 'vitest';
import { yAxis } from './chart-geometry.ts';
import { chooseRange, moveRange } from './selection.ts';
describe('chart selection', () => {
  const dates = ['2024-01-04', '2024-01-05', '2024-01-08', '2024-01-09'];
  it('moves holidays inward and rejects incomplete dates or one session', () => {
    expect(chooseRange(dates, '2024-01-04', '2024-01-07')).toEqual({ left: 0, right: 1 });
    expect(chooseRange(dates, '2024-01-06', '2024-01-08')).toBeNull();
    expect(chooseRange(dates, '2024-01-04', '2024-01-0')).toBeNull();
  });
  it('fits a narrow price range while zoomed and keeps full-range defaults', () => {
    const focused = yAxis(301, 304, 'linear', null, true);
    expect(focused.domain[0]).toBeGreaterThan(299);
    expect(focused.domain[1]).toBeGreaterThanOrEqual(304);
    expect(yAxis(301, 304, 'linear', null).domain[0]).toBe(0);
  });
  it('zooms and pans within loaded sessions', () => {
    const full = { left: 0, right: 3 };
    const zoom = moveRange(full, 4, 'in');
    expect(zoom).toEqual({ left: 2, right: 3 });
    expect(moveRange(zoom, 4, 'earlier')).toEqual({ left: 1, right: 2 });
    expect(moveRange(zoom, 4, 'later')).toEqual(zoom);
    expect(moveRange(zoom, 4, 'out')).toEqual(full);
  });
});
