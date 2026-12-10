import { medicalCenterNameSchema } from '../../domain/schemas/clinical';
import type { MedicalCenter, UUID } from '../../domain/types';
import { writeAudit } from '../audit/auditWriter';
import type { LogbookDb } from '../db/logbookDb';
import { nowIso } from '../records';
import { BaseRepository, RecordNotFoundError } from './baseRepository';

export class MedicalCenterRepository extends BaseRepository<MedicalCenter> {
  constructor(db: LogbookDb) {
    super(db, db.medicalCenters);
  }

  /**
   * Renames a center and refreshes the hospital-name snapshot on its live individual records (rule R9).
   * Everything is written in one transaction, so the snapshots never disagree with the center.
   */
  async rename(id: UUID, name: string): Promise<MedicalCenter> {
    const cleanName = medicalCenterNameSchema.parse(name);
    const db = this.db;
    return db.transaction(
      'rw',
      [db.medicalCenters, db.icuVisits, db.anesthesiaCases, db.nonORProcedures, db.auditLogs],
      async () => {
        const current = await db.medicalCenters.get(id);
        if (!current || current.isDeleted === 1) throw new RecordNotFoundError('medicalCenters', id);
        const now = nowIso();
        const updated: MedicalCenter = { ...current, name: cleanName, updatedAt: now };
        await db.medicalCenters.put(updated);
        await db.icuVisits
          .where('medicalCenterId')
          .equals(id)
          .filter((row) => row.isDeleted === 0)
          .modify((row) => {
            row.medicalCenterName = cleanName;
            row.updatedAt = now;
          });
        await db.anesthesiaCases
          .where('medicalCenterId')
          .equals(id)
          .filter((row) => row.isDeleted === 0)
          .modify((row) => {
            row.medicalCenterName = cleanName;
            row.updatedAt = now;
          });
        await db.nonORProcedures
          .where('medicalCenterId')
          .equals(id)
          .filter((row) => row.isDeleted === 0)
          .modify((row) => {
            row.medicalCenterName = cleanName;
            row.updatedAt = now;
          });
        await writeAudit(db, { action: 'update', entityType: 'medicalCenters', entityId: id, changedFields: ['name'] });
        return updated;
      },
    );
  }
}
