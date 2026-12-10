import { describe, expect, it } from 'vitest';
import { InvalidReferenceError } from '../../src/data/repositories/references';
import { NonORProcedureRepository } from '../../src/data/repositories/nonORProcedureRepository';
import { builtInId, builtInTechniqueId, createCenterWithUnit } from '../fixtures';
import { openTestDb } from '../helpers';

async function setup() {
  const db = await openTestDb();
  const center = await createCenterWithUnit(db);
  const procedureTypeId = await builtInId(db, 'NON_OR_COLONOSCOPY');
  const repo = new NonORProcedureRepository(db);
  const base = () => ({ medicalCenterId: center.id, procedureTypeId, caseDate: '2025-03-01' });
  return { db, repo, base };
}

describe('NonORProcedureRepository.createProcedure', () => {
  it('stores a procedure with only the required fields and takes the center name', async () => {
    const { db, repo, base } = await setup();

    const created = await repo.createProcedure(base());

    expect(created).toMatchObject({ medicalCenterName: 'Central Hospital', isDeleted: 0 });
    expect(await db.nonORProcedures.count()).toBe(1);
  });

  it('rejects a procedure type that is not a non-OR procedure', async () => {
    const { db, repo, base } = await setup();
    const orSpecialtyId = await builtInId(db, 'OR_SPECIALTY_GENERAL');

    await expect(repo.createProcedure({ ...base(), procedureTypeId: orSpecialtyId })).rejects.toBeInstanceOf(
      InvalidReferenceError,
    );
  });

  it('checks techniques when they are given', async () => {
    const { db, repo, base } = await setup();
    const sedationId = await builtInTechniqueId(db, 'MAC');

    await expect(repo.createProcedure({ ...base(), techniqueIds: [sedationId] })).resolves.toMatchObject({
      techniqueIds: [sedationId],
    });
    await expect(repo.createProcedure({ ...base(), techniqueIds: [crypto.randomUUID()] })).rejects.toBeInstanceOf(
      InvalidReferenceError,
    );
  });
});
