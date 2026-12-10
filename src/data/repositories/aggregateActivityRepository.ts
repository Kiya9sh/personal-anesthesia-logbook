import { aggregateInputSchema } from '../../domain/schemas/clinical';
import type { AggregateActivity, CivilDate, Module, UUID } from '../../domain/types';
import { writeAudit } from '../audit/auditWriter';
import type { LogbookDb } from '../db/logbookDb';
import { newBaseFields } from '../records';
import { BaseRepository } from './baseRepository';
import { requireIcuUnit, requireLiveCenter, requireLiveProcedure } from './references';

export class DuplicateAggregateError extends Error {
  constructor() {
    super('A count already exists for this unit or procedure on this day');
    this.name = 'DuplicateAggregateError';
  }
}

/** Rule R4: one live aggregate per module, center, day and unit or procedure. */
export function buildScopeKey(module: Module, medicalCenterId: UUID, scopeDate: CivilDate, scopeRefId: UUID): string {
  return `${module}|${medicalCenterId}|${scopeDate}|${scopeRefId}`;
}

export class AggregateActivityRepository extends BaseRepository<AggregateActivity> {
  constructor(db: LogbookDb) {
    super(db, db.aggregateActivities);
  }

  /** Validates the input, checks the scope reference, rejects a second live aggregate for the same scope, then writes. */
  async createAggregate(input: unknown): Promise<AggregateActivity> {
    const data = aggregateInputSchema.parse(input);
    return this.db.transaction(
      'rw',
      [this.db.medicalCenters, this.db.procedureTypes, this.db.aggregateActivities, this.db.auditLogs],
      async () => {
        const center = await requireLiveCenter(this.db, data.medicalCenterId);
        if (data.module === 'ICU') {
          requireIcuUnit(center, data.scopeRefId);
        } else {
          await requireLiveProcedure(this.db, data.scopeRefId, 'NON_OR');
        }
        const scopeKey = buildScopeKey(data.module, data.medicalCenterId, data.scopeDate, data.scopeRefId);
        const existing = await this.db.aggregateActivities
          .where('scopeKey')
          .equals(scopeKey)
          .filter((row) => row.isDeleted === 0)
          .first();
        if (existing) throw new DuplicateAggregateError();
        const record: AggregateActivity = { ...newBaseFields(), ...data, scopeKey };
        await this.db.aggregateActivities.add(record);
        await writeAudit(this.db, { action: 'create', entityType: 'aggregateActivities', entityId: record.id });
        return record;
      },
    );
  }
}
