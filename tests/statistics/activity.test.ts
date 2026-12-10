import { describe, expect, it } from 'vitest';
import { computeActivity, type ActivitySource } from '../../src/domain/statistics/activity';

const CENTER = 'center-a';
const OTHER_CENTER = 'center-b';

const source = (overrides: Partial<ActivitySource> = {}): ActivitySource => ({
  individual: [],
  aggregates: [],
  ...overrides,
});

const range = { from: '2025-03-01', to: '2025-03-31' };

describe('computeActivity', () => {
  it('adds aggregate patients to individually recorded ones for the same day (rule R3)', () => {
    const totals = computeActivity(
      source({
        individual: [0, 1, 2].map(() => ({ kind: 'ICU' as const, medicalCenterId: CENTER, date: '2025-03-01', isDeleted: 0 as const })),
        aggregates: [{ module: 'ICU', medicalCenterId: CENTER, date: '2025-03-01', count: 9, isDeleted: 0 }],
      }),
      range,
    );

    expect(totals.individual.ICU).toBe(3);
    expect(totals.aggregate.ICU).toBe(9);
    expect(totals.effective.ICU).toBe(12);
  });

  it('gives OR cases an effective count equal to their individual count', () => {
    const totals = computeActivity(
      source({
        individual: [{ kind: 'OR', medicalCenterId: CENTER, date: '2025-03-02', isDeleted: 0 }],
      }),
      range,
    );

    expect(totals.effective.OR).toBe(1);
  });

  it('ignores soft-deleted individual rows and aggregates', () => {
    const totals = computeActivity(
      source({
        individual: [{ kind: 'NON_OR', medicalCenterId: CENTER, date: '2025-03-02', isDeleted: 1 }],
        aggregates: [{ module: 'NON_OR', medicalCenterId: CENTER, date: '2025-03-02', count: 5, isDeleted: 1 }],
      }),
      range,
    );

    expect(totals.effective.NON_OR).toBe(0);
  });

  it('includes both ends of the period and excludes days outside it', () => {
    const totals = computeActivity(
      source({
        individual: [
          { kind: 'OR', medicalCenterId: CENTER, date: '2025-02-28', isDeleted: 0 },
          { kind: 'OR', medicalCenterId: CENTER, date: '2025-03-01', isDeleted: 0 },
          { kind: 'OR', medicalCenterId: CENTER, date: '2025-03-31', isDeleted: 0 },
          { kind: 'OR', medicalCenterId: CENTER, date: '2025-04-01', isDeleted: 0 },
        ],
      }),
      range,
    );

    expect(totals.individual.OR).toBe(2);
  });

  it('filters by medical center when one is given', () => {
    const totals = computeActivity(
      source({
        individual: [
          { kind: 'OR', medicalCenterId: CENTER, date: '2025-03-02', isDeleted: 0 },
          { kind: 'OR', medicalCenterId: OTHER_CENTER, date: '2025-03-02', isDeleted: 0 },
        ],
      }),
      { ...range, medicalCenterId: OTHER_CENTER },
    );

    expect(totals.individual.OR).toBe(1);
  });

  it('sums daily totals over a period', () => {
    const totals = computeActivity(
      source({
        aggregates: [
          { module: 'ICU', medicalCenterId: CENTER, date: '2025-03-01', count: 4, isDeleted: 0 },
          { module: 'ICU', medicalCenterId: CENTER, date: '2025-03-02', count: 6, isDeleted: 0 },
        ],
      }),
      range,
    );

    expect(totals.aggregate.ICU).toBe(10);
  });

  it('refuses a period that starts after it ends', () => {
    expect(() => computeActivity(source(), { from: '2025-03-31', to: '2025-03-01' })).toThrow(RangeError);
  });
});
