import { describe, expect, it } from 'vitest';
import { AnesthesiaCaseRepository } from '../../src/data/repositories/anesthesiaCaseRepository';
import { InvalidReferenceError } from '../../src/data/repositories/references';
import { builtInId, builtInTechniqueId, createCenterWithUnit } from '../fixtures';
import { openTestDb } from '../helpers';

async function setup() {
  const db = await openTestDb();
  const center = await createCenterWithUnit(db);
  const specialtyId = await builtInId(db, 'OR_SPECIALTY_GENERAL');
  const techniqueId = await builtInTechniqueId(db, 'GA_ETT');
  const repo = new AnesthesiaCaseRepository(db);
  const base = () => ({
    medicalCenterId: center.id,
    caseDate: '2025-03-01',
    specialtyId,
    procedureText: 'Cholecystectomy',
    techniqueIds: [techniqueId],
    asaClass: 2,
    urgency: 'elective',
  });
  return { db, repo, specialtyId, techniqueId, base };
}

describe('AnesthesiaCaseRepository.createCase', () => {
  it('takes the hospital name from the center and audits the create', async () => {
    const { db, repo, base } = await setup();

    const created = await repo.createCase(base());

    expect(created).toMatchObject({ medicalCenterName: 'Central Hospital', isDeleted: 0 });
    const logs = await db.auditLogs.where('entityType').equals('anesthesiaCases').toArray();
    expect(logs).toEqual([expect.objectContaining({ action: 'create', entityId: created.id })]);
  });

  it('removes repeated technique IDs', async () => {
    const { repo, techniqueId, base } = await setup();

    const created = await repo.createCase({ ...base(), techniqueIds: [techniqueId, techniqueId] });

    expect(created.techniqueIds).toEqual([techniqueId]);
  });

  it('needs a procedure from the list or a description', async () => {
    const { repo, base } = await setup();
    const withoutText = { ...base(), procedureText: undefined };

    await expect(repo.createCase(withoutText)).rejects.toThrow('Choose a procedure');
  });

  it('needs at least one technique', async () => {
    const { repo, base } = await setup();

    await expect(repo.createCase({ ...base(), techniqueIds: [] })).rejects.toThrow('Select at least one technique');
  });

  it('rejects a deleted technique', async () => {
    const { db, repo, techniqueId, base } = await setup();
    await db.anesthesiaTechniques.update(techniqueId, { isDeleted: 1, deletedAt: new Date().toISOString() });

    await expect(repo.createCase(base())).rejects.toBeInstanceOf(InvalidReferenceError);
  });

  it('rejects a specialty that is not an OR specialty', async () => {
    const { db, repo, base } = await setup();
    const nonOrId = await builtInId(db, 'NON_OR_ENDOSCOPY');

    await expect(repo.createCase({ ...base(), specialtyId: nonOrId })).rejects.toBeInstanceOf(InvalidReferenceError);
    expect(await db.anesthesiaCases.count()).toBe(0);
  });

  it('rejects durations and ASA classes out of range', async () => {
    const { repo, base } = await setup();

    await expect(repo.createCase({ ...base(), durationMinutes: 0 })).rejects.toThrow();
    await expect(repo.createCase({ ...base(), durationMinutes: 1441 })).rejects.toThrow();
    await expect(repo.createCase({ ...base(), asaClass: 7 })).rejects.toThrow();
  });
});
