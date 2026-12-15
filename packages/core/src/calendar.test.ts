import { describe, expect, it } from 'vitest';
import { hasMissingSession, lastSessionOnOrBefore, usEquityCalendar } from './calendar.ts';
import { addDays, type CivilDate } from './dates.ts';

function sessionsIn(year: number): CivilDate[] {
  const days: CivilDate[] = [];
  for (let d = `${year}-01-01`; d <= `${year}-12-31`; d = addDays(d, 1)) {
    if (usEquityCalendar.isSession(d)) days.push(d);
  }
  return days;
}

function closedWeekdays(year: number): CivilDate[] {
  const days: CivilDate[] = [];
  for (let d = `${year}-01-01`; d <= `${year}-12-31`; d = addDays(d, 1)) {
    const weekday = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !usEquityCalendar.isSession(d)) days.push(d);
  }
  return days;
}

describe('U.S. equity session calendar', () => {
  it('matches the published NYSE holiday schedules', () => {
    expect(closedWeekdays(2024)).toEqual([
      '2024-01-01',
      '2024-01-15',
      '2024-02-19',
      '2024-03-29',
      '2024-05-27',
      '2024-06-19',
      '2024-07-04',
      '2024-09-02',
      '2024-11-28',
      '2024-12-25',
    ]);
    expect(closedWeekdays(2026)).toEqual([
      '2026-01-01',
      '2026-01-19',
      '2026-02-16',
      '2026-04-03',
      '2026-05-25',
      '2026-06-19',
      '2026-07-03',
      '2026-09-07',
      '2026-11-26',
      '2026-12-25',
    ]);
  });

  it('applies the weekend observance rules', () => {
    // 2022: New Year's Day fell on a Saturday (not observed); Juneteenth on a Sunday.
    expect(usEquityCalendar.isSession('2021-12-31')).toBe(true);
    expect(usEquityCalendar.isSession('2022-06-20')).toBe(false);
    expect(usEquityCalendar.isSession('2022-12-26')).toBe(false);
    // Juneteenth was not a market holiday before 2022.
    expect(usEquityCalendar.isSession('2021-06-18')).toBe(true);
  });

  it('includes special closures', () => {
    expect(usEquityCalendar.isSession('2001-09-11')).toBe(false);
    expect(usEquityCalendar.isSession('2012-10-30')).toBe(false);
    expect(usEquityCalendar.isSession('2025-01-09')).toBe(false);
  });

  it('has the known number of sessions per year', () => {
    expect(sessionsIn(2022)).toHaveLength(251);
    expect(sessionsIn(2023)).toHaveLength(250);
    expect(sessionsIn(2024)).toHaveLength(252);
  });

  it('reports unknown outside its coverage', () => {
    expect(usEquityCalendar.isSession('1999-12-31')).toBeUndefined();
    expect(hasMissingSession(usEquityCalendar, '1999-12-30', '2000-01-04')).toBeUndefined();
  });

  it('distinguishes closed days from missing sessions', () => {
    expect(hasMissingSession(usEquityCalendar, '2024-03-28', '2024-04-01')).toBe(false);
    expect(hasMissingSession(usEquityCalendar, '2024-04-01', '2024-04-03')).toBe(true);
    expect(lastSessionOnOrBefore(usEquityCalendar, '2024-03-31')).toBe('2024-03-28');
  });
});
