import { describe, expect, it } from 'vitest';
import type { LogbookDb } from '../../src/data/db/logbookDb';
import { BaseRepository } from '../../src/data/repositories/baseRepository';
import { DuplicateVisitError, IcuVisitRepository } from '../../src/data/repositories/icuVisitRepository';
import { InvalidReferenceError } from '../../src/data/repositories/references';
import { openTestDb } from '../helpers';

const UNIT_ID = crypto.randomUUID();

async function createCenter(db: LogbookDb, name: string, sortOrder: number) {
  return new BaseRepository(db, db.medicalCenters).create({
    name,
    isActive: true,
    sortOrder,
    icuUnits: [{ id: UNIT_ID, name: 'ICU A', isActive: true }],
  });
}

async function setup() {
  const db = await openTestDb();
  const center = await createCenter(db, 'Central Hospital', 1);
  const patient = await new BaseRepository(db, db.patients).create({});
  const repo = new IcuVisitRepository(db);
  const visit = (overrides: Record<string, unknown> = {}) => ({
    medicalCenterId: center.id,
    unitId: UNIT_ID,
    visitDate: '2025-03-01',
    ...overrides,
  });
  return { db, center, patientId: patient.id, repo, visit };
}

describe('IcuVisitRepository.createVisit', () => {
  it('takes the hospital name from the center and writes one create audit entry for the visit', async () => {
    const { db, patientId, repo, visit } = await setup();

    const created = await repo.createVisit(visit({ patientId }));

    expect(created).toMatchObject({ medicalCenterName: 'Central Hospital', isDeleted: 0 });
    const logs = await db.auditLogs.where('entityType').equals('icuVisits').toArray();
    expect(logs).toEqual([expect.objectContaining({ action: 'create', entityId: created.id })]);
  });

  it('rejects a second visit for the same patient, center and day', async () => {
    const { db, patientId, repo, visit } = await setup();
    await repo.createVisit(visit({ patientId }));

    await expect(repo.createVisit(visit({ patientId }))).rejects.toBeInstanceOf(DuplicateVisitError);
    expect(await db.icuVisits.count()).toBe(1);
  });

  it('allows the same patient on another day and rejects a second center on the same day', async () => {
    const { db, center, patientId, repo, visit } = await setup();
    const otherCenter = await createCenter(db, 'Second Hospital', 2);
    await repo.createVisit(visit({ patientId }));

    await repo.createVisit(visit({ patientId, visitDate: '2025-03-02' }));
    await expect(repo.createVisit(visit({ patientId, medicalCenterId: otherCenter.id }))).rejects.toBeInstanceOf(DuplicateVisitError);
    await repo.createVisit(visit());
    await repo.createVisit(visit());

    expect(center.id).not.toBe(otherCenter.id);
    expect(await db.icuVisits.count()).toBe(4);
  });

  it('enforces the patient-day duplicate rule when updating a visit', async () => {
    const { db, patientId, repo, visit } = await setup();
    const first = await repo.createVisit(visit({ patientId }));
    const second = await repo.createVisit(visit({ visitDate: '2025-03-02', patientId }));
    await expect(repo.updateVisit(second.id, visit({ patientId }))).rejects.toBeInstanceOf(DuplicateVisitError);
    expect(await db.icuVisits.get(second.id)).toMatchObject({ visitDate: '2025-03-02' });
    expect(await db.icuVisits.get(first.id)).toBeDefined();
  });

  it('allows a new visit after the earlier one for that day was deleted', async () => {
    const { patientId, repo, visit } = await setup();
    const first = await repo.createVisit(visit({ patientId }));
    await repo.softDelete(first.id);

    await expect(repo.createVisit(visit({ patientId }))).resolves.toMatchObject({ isDeleted: 0 });
  });

  it('rejects invalid input before writing anything', async () => {
    const { db, repo, visit } = await setup();

    await expect(repo.createVisit(visit({ visitDate: '2025-02-30' }))).rejects.toThrow();
    expect(await db.icuVisits.count()).toBe(0);
  });

  it('rejects a center that does not exist or was deleted', async () => {
    const { db, center, repo, visit } = await setup();
    await expect(repo.createVisit(visit({ medicalCenterId: crypto.randomUUID() }))).rejects.toBeInstanceOf(
      InvalidReferenceError,
    );

    await new BaseRepository(db, db.medicalCenters).softDelete(center.id);
    await expect(repo.createVisit(visit())).rejects.toBeInstanceOf(InvalidReferenceError);
    expect(await db.icuVisits.count()).toBe(0);
  });

  it('rejects an ICU unit that does not belong to the center', async () => {
    const { repo, visit } = await setup();

    await expect(repo.createVisit(visit({ unitId: crypto.randomUUID() }))).rejects.toBeInstanceOf(
      InvalidReferenceError,
    );
  });

  it('rejects a patient that does not exist', async () => {
    const { repo, visit } = await setup();

    await expect(repo.createVisit(visit({ patientId: crypto.randomUUID() }))).rejects.toBeInstanceOf(
      InvalidReferenceError,
    );
  });
});
