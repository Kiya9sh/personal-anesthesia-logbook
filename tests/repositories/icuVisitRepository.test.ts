import { describe, expect, it } from 'vitest';
import { DuplicateVisitError, IcuVisitRepository } from '../../src/data/repositories/icuVisitRepository';
import { openTestDb } from '../helpers';

const visit = (overrides: Record<string, unknown> = {}) => ({
  medicalCenterId: CENTER,
  medicalCenterName: 'Central Hospital',
  unitId: crypto.randomUUID(),
  visitDate: '2025-03-01',
  ...overrides,
});

const CENTER = crypto.randomUUID();
const PATIENT = crypto.randomUUID();

describe('IcuVisitRepository.createVisit', () => {
  it('stores the hospital name snapshot and writes one create audit entry', async () => {
    const db = await openTestDb();
    const repo = new IcuVisitRepository(db);

    const created = await repo.createVisit(visit({ patientId: PATIENT }));

    expect(created).toMatchObject({ medicalCenterName: 'Central Hospital', isDeleted: 0 });
    const logs = await db.auditLogs.toArray();
    expect(logs).toEqual([expect.objectContaining({ action: 'create', entityType: 'icuVisits', entityId: created.id })]);
  });

  it('rejects a second visit for the same patient, center and day', async () => {
    const db = await openTestDb();
    const repo = new IcuVisitRepository(db);
    await repo.createVisit(visit({ patientId: PATIENT }));

    await expect(repo.createVisit(visit({ patientId: PATIENT }))).rejects.toBeInstanceOf(DuplicateVisitError);
    expect(await db.icuVisits.count()).toBe(1);
  });

  it('allows the same patient on another day, at another center, or with no patient ID', async () => {
    const db = await openTestDb();
    const repo = new IcuVisitRepository(db);
    await repo.createVisit(visit({ patientId: PATIENT }));

    await repo.createVisit(visit({ patientId: PATIENT, visitDate: '2025-03-02' }));
    await repo.createVisit(visit({ patientId: PATIENT, medicalCenterId: crypto.randomUUID() }));
    await repo.createVisit(visit());
    await repo.createVisit(visit());

    expect(await db.icuVisits.count()).toBe(5);
  });

  it('allows a new visit after the earlier one for that day was deleted', async () => {
    const db = await openTestDb();
    const repo = new IcuVisitRepository(db);
    const first = await repo.createVisit(visit({ patientId: PATIENT }));
    await repo.softDelete(first.id);

    await expect(repo.createVisit(visit({ patientId: PATIENT }))).resolves.toMatchObject({ isDeleted: 0 });
  });

  it('rejects invalid input before writing anything', async () => {
    const db = await openTestDb();
    const repo = new IcuVisitRepository(db);

    await expect(repo.createVisit(visit({ visitDate: '2025-02-30' }))).rejects.toThrow();
    expect(await db.icuVisits.count()).toBe(0);
    expect(await db.auditLogs.count()).toBe(0);
  });
});
