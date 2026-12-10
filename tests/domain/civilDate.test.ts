import { describe, expect, it } from 'vitest';
import { isRealCivilDate, todayCivil } from '../../src/domain/calendar/civilDate';

describe('todayCivil', () => {
  it('formats the local date with zero padding', () => {
    expect(todayCivil(new Date(2025, 0, 5, 23, 30))).toBe('2025-01-05');
    expect(todayCivil(new Date(2025, 11, 31, 0, 0))).toBe('2025-12-31');
  });
});

describe('isRealCivilDate', () => {
  it('accepts real days, including leap days in leap years', () => {
    expect(isRealCivilDate('2024-02-29')).toBe(true);
    expect(isRealCivilDate('2025-03-01')).toBe(true);
  });

  it('rejects days that do not exist', () => {
    expect(isRealCivilDate('2025-02-29')).toBe(false);
    expect(isRealCivilDate('2025-04-31')).toBe(false);
    expect(isRealCivilDate('2025-13-01')).toBe(false);
    expect(isRealCivilDate('not-a-date')).toBe(false);
  });
});
