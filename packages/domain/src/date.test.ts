import { describe, expect, it } from 'vitest';
import { bdToday, formatDate, shiftDate } from './date';

describe('dates', () => {
  it('shifts across month ends, year ends and leap days', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2027-01-01', -1)).toBe('2026-12-31');
    expect(shiftDate('2028-02-28', 1)).toBe('2028-02-29');
    expect(shiftDate('2027-02-28', 1)).toBe('2027-03-01');
    expect(shiftDate('2026-12-13', 0)).toBe('2026-12-13');
  });

  it('knows it is already tomorrow in Bangladesh after 18:00 UTC', () => {
    expect(bdToday(Date.UTC(2026, 11, 13, 17, 59))).toBe('2026-12-13');
    expect(bdToday(Date.UTC(2026, 11, 13, 18, 0))).toBe('2026-12-14');
  });

  it('formats as day/month/year', () => {
    expect(formatDate('2026-12-13')).toBe('১৩/১২/২০২৬');
    expect(formatDate('2026-12-13', false)).toBe('13/12/2026');
  });
});
