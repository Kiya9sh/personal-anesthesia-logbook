import { icuVisitInputSchema } from '../../domain/schemas/clinical';
import type { ICUVisit } from '../../domain/types';
import { writeAudit } from '../audit/auditWriter';
import type { LogbookDb } from '../db/logbookDb';
import { newBaseFields } from '../records';
import { BaseRepository } from './baseRepository';
import { requireIcuUnit, requireLiveCenter, requireLivePatient } from './references';

export class DuplicateVisitError extends Error {
  constructor() {
    super('This patient already has an ICU visit at this medical center on this day');
    this.name = 'DuplicateVisitError';
  }
}

export class IcuVisitRepository extends BaseRepository<ICUVisit> {
  constructor(db: LogbookDb) {
    super(db, db.icuVisits);
  }

  /**
   * Validates the input, checks that the center, ICU unit and patient exist and are live, then writes
   * the visit and its audit entry in one transaction. The hospital name is taken from the center record.
   * Enforces one visit per patient per day per medical center (rule R5). Visits without a patient are not checked.
   */
  async createVisit(input: unknown): Promise<ICUVisit> {
    const data = icuVisitInputSchema.parse(input);
    return this.db.transaction(
      'rw',
      [this.db.medicalCenters, this.db.patients, this.db.icuVisits, this.db.auditLogs],
      async () => {
        const center = await requireLiveCenter(this.db, data.medicalCenterId);
        requireIcuUnit(center, data.unitId);
        if (data.patientId !== undefined) {
          await requireLivePatient(this.db, data.patientId);
          const existing = await this.db.icuVisits
            .where('[medicalCenterId+visitDate+patientId]')
            .equals([data.medicalCenterId, data.visitDate, data.patientId])
            .filter((visit) => visit.isDeleted === 0)
            .first();
          if (existing) throw new DuplicateVisitError();
        }
        const record: ICUVisit = { ...newBaseFields(), ...data, medicalCenterName: center.name };
        await this.db.icuVisits.add(record);
        await writeAudit(this.db, { action: 'create', entityType: 'icuVisits', entityId: record.id });
        return record;
      },
    );
  }
}
