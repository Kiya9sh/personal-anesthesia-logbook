import { describe, expect, it } from 'vitest';
import { icuVisitInputSchema } from '../../src/domain/schemas/clinical';

const valid = () => ({
  medicalCenterId: crypto.randomUUID(),
  medicalCenterName: 'Central Hospital',
  unitId: crypto.randomUUID(),
  visitDate: '2025-03-01',
});

describe('icuVisitInputSchema', () => {
  it('accepts a minimal visit', () => {
    expect(icuVisitInputSchema.safeParse(valid()).success).toBe(true);
  });

  it('rejects a date that does not exist', () => {
    expect(icuVisitInputSchema.safeParse({ ...valid(), visitDate: '2025-02-30' }).success).toBe(false);
  });

  it('rejects a date before 2000 or in the future', () => {
    expect(icuVisitInputSchema.safeParse({ ...valid(), visitDate: '1999-12-31' }).success).toBe(false);
    expect(icuVisitInputSchema.safeParse({ ...valid(), visitDate: '2999-01-01' }).success).toBe(false);
  });

  it('rejects a date that is not YYYY-MM-DD', () => {
    expect(icuVisitInputSchema.safeParse({ ...valid(), visitDate: '01/03/2025' }).success).toBe(false);
  });

  it('rejects a blank hospital name and over-long notes', () => {
    expect(icuVisitInputSchema.safeParse({ ...valid(), medicalCenterName: '   ' }).success).toBe(false);
    expect(icuVisitInputSchema.safeParse({ ...valid(), clinicalNotes: 'x'.repeat(2001) }).success).toBe(false);
  });

  it('rejects an id that is not a UUID', () => {
    expect(icuVisitInputSchema.safeParse({ ...valid(), unitId: 'unit-a' }).success).toBe(false);
  });

  it('strips unknown fields', () => {
    const parsed = icuVisitInputSchema.parse({ ...valid(), patientName: 'Not allowed here' });
    expect(parsed).not.toHaveProperty('patientName');
  });
});
