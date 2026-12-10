import { describe, expect, it } from 'vitest';
import { fromJalali, isLeapJalali, jalaliMonthLength, toJalali } from '../../src/domain/calendar/jalali';
import type { CivilDate } from '../../src/domain/types';

const DAY_MS = 86_400_000;

/** Every Gregorian day from 2000-01-01 up to, not including, 2100-01-01. */
function everyDay(): CivilDate[] {
  const days: CivilDate[] = [];
  for (let time = Date.UTC(2000, 0, 1); time < Date.UTC(2100, 0, 1); time += DAY_MS) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return days;
}

const DAYS = everyDay();

describe('Jalali conversion', () => {
  it('matches a known Nowruz: 2021-03-21 is 1 Farvardin 1400', () => {
    expect(toJalali('2021-03-21')).toEqual({ year: 1400, month: 1, day: 1 });
    expect(fromJalali({ year: 1400, month: 1, day: 1 })).toBe('2021-03-21');
  });

  it('round-trips every day from 2000 to 2099', () => {
    for (const day of DAYS) {
      expect(fromJalali(toJalali(day))).toBe(day);
    }
  });

  it('keeps every day inside its month length', () => {
    for (const day of DAYS) {
      const { year, month, day: dayOfMonth } = toJalali(day);
      expect(month).toBeGreaterThanOrEqual(1);
      expect(dayOfMonth).toBeLessThanOrEqual(jalaliMonthLength(year, month));
    }
  });

  it('falls Nowruz on 19 to 21 March every year', () => {
    for (const day of DAYS) {
      const jalali = toJalali(day);
      if (jalali.month === 1 && jalali.day === 1) {
        expect(day.slice(5)).toMatch(/^03-(19|20|21)$/);
      }
    }
  });

  it('makes each Persian year 365 or 366 days, and 366 exactly when the year is leap', () => {
    for (let year = 1380; year < 1480; year += 1) {
      const start = Date.parse(fromJalali({ year, month: 1, day: 1 }));
      const next = Date.parse(fromJalali({ year: year + 1, month: 1, day: 1 }));
      const length = (next - start) / DAY_MS;
      expect([365, 366]).toContain(length);
      expect(length === 366).toBe(isLeapJalali(year));
    }
  });

  it('gives the standard month lengths', () => {
    expect(jalaliMonthLength(1404, 1)).toBe(31);
    expect(jalaliMonthLength(1404, 6)).toBe(31);
    expect(jalaliMonthLength(1404, 7)).toBe(30);
    expect(jalaliMonthLength(1404, 11)).toBe(30);
  });

  it('refuses dates that do not exist', () => {
    expect(() => fromJalali({ year: 1404, month: 13, day: 1 })).toThrow(RangeError);
    expect(() => fromJalali({ year: 1404, month: 7, day: 31 })).toThrow(RangeError);
    expect(() => jalaliMonthLength(1404, 0)).toThrow(RangeError);
  });
});
