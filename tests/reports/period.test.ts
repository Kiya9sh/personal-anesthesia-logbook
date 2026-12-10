import { describe, expect, it } from 'vitest';
import { resolvePeriod } from '../../src/domain/reports/period';

describe('resolvePeriod', () => {
  it('resolves a single day to itself', () => {
    expect(resolvePeriod({ kind: 'day', date: '2025-03-01' })).toEqual({ from: '2025-03-01', to: '2025-03-01' });
  });

  it('resolves Gregorian months, including leap February', () => {
    expect(resolvePeriod({ kind: 'gregorianMonth', year: 2024, month: 2 })).toEqual({
      from: '2024-02-01',
      to: '2024-02-29',
    });
    expect(resolvePeriod({ kind: 'gregorianMonth', year: 2025, month: 4 })).toEqual({
      from: '2025-04-01',
      to: '2025-04-30',
    });
  });

  it('resolves a Gregorian year', () => {
    expect(resolvePeriod({ kind: 'gregorianYear', year: 2025 })).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  });

  it('resolves a Jalali month: 1 Farvardin 1404 is 2025-03-21 and Farvardin has 31 days', () => {
    expect(resolvePeriod({ kind: 'jalaliMonth', year: 1404, month: 1 })).toEqual({
      from: '2025-03-21',
      to: '2025-04-20',
    });
  });

  it('resolves a Jalali month that starts in the middle of a Gregorian month: 1 Mehr 1404 is 2025-09-23', () => {
    const range = resolvePeriod({ kind: 'jalaliMonth', year: 1404, month: 7 });
    expect(range.from).toBe('2025-09-23');
    expect(range.to).toBe('2025-10-22');
  });

  it('resolves a Jalali year to the day before the next Nowruz', () => {
    expect(resolvePeriod({ kind: 'jalaliYear', year: 1404 })).toEqual({ from: '2025-03-21', to: '2026-03-20' });
  });

  it('refuses a custom period that starts after it ends', () => {
    expect(() => resolvePeriod({ kind: 'custom', from: '2025-03-02', to: '2025-03-01' })).toThrow(RangeError);
  });
});
