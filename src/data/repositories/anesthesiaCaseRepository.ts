import { anesthesiaCaseInputSchema } from '../../domain/schemas/clinical';
import type { AnesthesiaCase } from '../../domain/types';
import { writeAudit } from '../audit/auditWriter';
import type { LogbookDb } from '../db/logbookDb';
import { newBaseFields, nowIso } from '../records';
import { BaseRepository, RecordNotFoundError } from './baseRepository';
import { requireActiveTechniques, requireLiveCenter, requireLivePatient, requireLiveProcedure } from './references';

export class AnesthesiaCaseRepository extends BaseRepository<AnesthesiaCase> {
  constructor(db: LogbookDb) {
    super(db, db.anesthesiaCases);
  }

  /**
   * Validates the input, checks every reference, then writes the case and its audit entry in one transaction.
   * The hospital name is taken from the center record.
   */
  async createCase(input: unknown): Promise<AnesthesiaCase> {
    const data = anesthesiaCaseInputSchema.parse(input);
    return this.db.transaction(
      'rw',
      [
        this.db.medicalCenters,
        this.db.patients,
        this.db.procedureTypes,
        this.db.anesthesiaTechniques,
        this.db.anesthesiaCases,
        this.db.auditLogs,
      ],
      async () => {
        const center = await requireLiveCenter(this.db, data.medicalCenterId);
        await requireLiveProcedure(this.db, data.specialtyId, 'OR_SPECIALTY');
        if (data.procedureTypeId !== undefined) {
          await requireLiveProcedure(this.db, data.procedureTypeId, 'OR_PROCEDURE');
        }
        await requireActiveTechniques(this.db, data.techniqueIds);
        if (data.patientId !== undefined) await requireLivePatient(this.db, data.patientId);
        const record: AnesthesiaCase = { ...newBaseFields(), ...data, medicalCenterName: center.name };
        await this.db.anesthesiaCases.add(record);
        await writeAudit(this.db, { action: 'create', entityType: 'anesthesiaCases', entityId: record.id });
        return record;
      },
    );
  }

  async updateCase(id: string, input: unknown): Promise<AnesthesiaCase> {
    const data = anesthesiaCaseInputSchema.parse(input);
    return this.db.transaction('rw', [this.db.medicalCenters, this.db.patients, this.db.procedureTypes, this.db.anesthesiaTechniques, this.db.anesthesiaCases, this.db.auditLogs], async () => {
      const current = await this.db.anesthesiaCases.get(id);
      if (!current || current.isDeleted === 1) throw new RecordNotFoundError('anesthesiaCases', id);
      const center = await requireLiveCenter(this.db, data.medicalCenterId);
      await requireLiveProcedure(this.db, data.specialtyId, 'OR_SPECIALTY');
      if (data.procedureTypeId !== undefined) await requireLiveProcedure(this.db, data.procedureTypeId, 'OR_PROCEDURE');
      await requireActiveTechniques(this.db, data.techniqueIds);
      if (data.patientId !== undefined) await requireLivePatient(this.db, data.patientId);
      const updated: AnesthesiaCase = { ...current, ...data, medicalCenterName: center.name, updatedAt: nowIso() };
      await this.db.anesthesiaCases.put(updated);
      await writeAudit(this.db, { action: 'update', entityType: 'anesthesiaCases', entityId: id, changedFields: Object.keys(data) });
      return updated;
    });
  }
}
