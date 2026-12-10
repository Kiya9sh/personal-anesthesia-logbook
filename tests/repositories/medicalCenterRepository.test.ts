import { describe, expect, it } from 'vitest';
import { AnesthesiaCaseRepository } from '../../src/data/repositories/anesthesiaCaseRepository';
import { BaseRepository, RecordNotFoundError } from '../../src/data/repositories/baseRepository';
import { IcuVisitRepository } from '../../src/data/repositories/icuVisitRepository';
import { MedicalCenterRepository } from '../../src/data/repositories/medicalCenterRepository';
import { NonORProcedureRepository } from '../../src/data/repositories/nonORProcedureRepository';
import { builtInId, builtInTechniqueId, createCenterWithUnit, ICU_UNIT_ID } from '../fixtures';
import { openTestDb } from '../helpers';

describe('MedicalCenterRepository.rename', () => {
  it('updates the hospital-name snapshot on live individual records and leaves deleted ones alone (rule R9)', async () => {
    const db = await openTestDb();
    const center = await createCenterWithUnit(db, 'Central Hospital');
    const specialtyId = await builtInId(db, 'OR_SPECIALTY_GENERAL');
    const techniqueId = await builtInTechniqueId(db, 'GA_ETT');
    const colonoscopyId = await builtInId(db, 'NON_OR_COLONOSCOPY');

    const visit = await new IcuVisitRepository(db).createVisit({
      medicalCenterId: center.id,
      unitId: ICU_UNIT_ID,
      visitDate: '2025-03-01',
    });
    const deletedVisit = await new IcuVisitRepository(db).createVisit({
      medicalCenterId: center.id,
      unitId: ICU_UNIT_ID,
      visitDate: '2025-03-02',
    });
    await new BaseRepository(db, db.icuVisits).softDelete(deletedVisit.id);
    const aCase = await new AnesthesiaCaseRepository(db).createCase({
      medicalCenterId: center.id,
      caseDate: '2025-03-01',
      specialtyId,
      procedureText: 'Cholecystectomy',
      techniqueIds: [techniqueId],
      asaClass: 2,
      urgency: 'elective',
    });
    const procedure = await new NonORProcedureRepository(db).createProcedure({
      medicalCenterId: center.id,
      procedureTypeId: colonoscopyId,
      caseDate: '2025-03-01',
    });

    await new MedicalCenterRepository(db).rename(center.id, '  Renamed Hospital  ');

    expect((await db.medicalCenters.get(center.id))?.name).toBe('Renamed Hospital');
    expect((await db.icuVisits.get(visit.id))?.medicalCenterName).toBe('Renamed Hospital');
    expect((await db.anesthesiaCases.get(aCase.id))?.medicalCenterName).toBe('Renamed Hospital');
    expect((await db.nonORProcedures.get(procedure.id))?.medicalCenterName).toBe('Renamed Hospital');
    expect((await db.icuVisits.get(deletedVisit.id))?.medicalCenterName).toBe('Central Hospital');
  });

  it('writes one update audit entry that names the field and never the value', async () => {
    const db = await openTestDb();
    const center = await createCenterWithUnit(db, 'Central Hospital');

    await new MedicalCenterRepository(db).rename(center.id, 'Secret Name');

    const updates = (await db.auditLogs.toArray()).filter(
      (log) => log.entityType === 'medicalCenters' && log.action === 'update',
    );
    expect(updates).toHaveLength(1);
    expect(updates[0]?.changedFields).toEqual(['name']);
    expect(JSON.stringify(await db.auditLogs.toArray())).not.toContain('Secret Name');
  });

  it('rejects a blank name and an unknown center', async () => {
    const db = await openTestDb();
    const center = await createCenterWithUnit(db);
    const repo = new MedicalCenterRepository(db);

    await expect(repo.rename(center.id, '   ')).rejects.toThrow();
    await expect(repo.rename(crypto.randomUUID(), 'Any Name')).rejects.toBeInstanceOf(RecordNotFoundError);
  });
});
