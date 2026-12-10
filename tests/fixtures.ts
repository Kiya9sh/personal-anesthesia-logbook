import { BaseRepository } from '../src/data/repositories/baseRepository';
import type { LogbookDb } from '../src/data/db/logbookDb';
import type { MedicalCenter } from '../src/domain/types';

export const ICU_UNIT_ID = crypto.randomUUID();

export async function createCenterWithUnit(db: LogbookDb, name = 'Central Hospital'): Promise<MedicalCenter> {
  return new BaseRepository(db, db.medicalCenters).create({
    name,
    isActive: true,
    sortOrder: 1,
    icuUnits: [{ id: ICU_UNIT_ID, name: 'ICU A', isActive: true }],
  });
}

export async function builtInId(db: LogbookDb, builtInKey: string): Promise<string> {
  const row = await db.procedureTypes.where('builtInKey').equals(builtInKey).first();
  if (!row) throw new Error(`${builtInKey} is not seeded`);
  return row.id;
}

export async function builtInTechniqueId(db: LogbookDb, key: string): Promise<string> {
  const row = await db.anesthesiaTechniques.where('key').equals(key).first();
  if (!row) throw new Error(`${key} is not seeded`);
  return row.id;
}
