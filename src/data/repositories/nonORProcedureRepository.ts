import { nonORProcedureInputSchema } from '../../domain/schemas/clinical';
import type { NonORProcedure } from '../../domain/types';
import { writeAudit } from '../audit/auditWriter';
import type { LogbookDb } from '../db/logbookDb';
import { newBaseFields, nowIso } from '../records';
import { BaseRepository, RecordNotFoundError } from './baseRepository';
import { requireActiveTechniques, requireLiveCenter, requireLivePatient, requireLiveProcedure } from './references';

export class NonORProcedureRepository extends BaseRepository<NonORProcedure> {
  constructor(db: LogbookDb) {
    super(db, db.nonORProcedures);
  }

  /**
   * Validates the input, checks every reference, then writes the procedure and its audit entry in one transaction.
   * The hospital name is taken from the center record.
   */
  async createProcedure(input: unknown): Promise<NonORProcedure> {
    const data = nonORProcedureInputSchema.parse(input);
    return this.db.transaction(
      'rw',
      [
        this.db.medicalCenters,
        this.db.patients,
        this.db.procedureTypes,
        this.db.anesthesiaTechniques,
        this.db.nonORProcedures,
        this.db.auditLogs,
      ],
      async () => {
        const center = await requireLiveCenter(this.db, data.medicalCenterId);
        await requireLiveProcedure(this.db, data.procedureTypeId, 'NON_OR');
        if (data.techniqueIds !== undefined) await requireActiveTechniques(this.db, data.techniqueIds);
        if (data.patientId !== undefined) await requireLivePatient(this.db, data.patientId);
        const record: NonORProcedure = { ...newBaseFields(), ...data, medicalCenterName: center.name };
        await this.db.nonORProcedures.add(record);
        await writeAudit(this.db, { action: 'create', entityType: 'nonORProcedures', entityId: record.id });
        return record;
      },
    );
  }

  async updateProcedure(id: string, input: unknown): Promise<NonORProcedure> {
    const data = nonORProcedureInputSchema.parse(input);
    return this.db.transaction('rw', [this.db.medicalCenters, this.db.patients, this.db.procedureTypes, this.db.anesthesiaTechniques, this.db.nonORProcedures, this.db.auditLogs], async () => {
      const current = await this.db.nonORProcedures.get(id);
      if (!current || current.isDeleted === 1) throw new RecordNotFoundError('nonORProcedures', id);
      const center = await requireLiveCenter(this.db, data.medicalCenterId);
      await requireLiveProcedure(this.db, data.procedureTypeId, 'NON_OR');
      if (data.techniqueIds !== undefined) await requireActiveTechniques(this.db, data.techniqueIds);
      if (data.patientId !== undefined) await requireLivePatient(this.db, data.patientId);
      const updated: NonORProcedure = { ...current, ...data, medicalCenterName: center.name, updatedAt: nowIso() };
      await this.db.nonORProcedures.put(updated);
      await writeAudit(this.db, { action: 'update', entityType: 'nonORProcedures', entityId: id, changedFields: Object.keys(data) });
      return updated;
    });
  }
}
