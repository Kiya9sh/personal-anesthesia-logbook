import type { Table } from 'dexie';
import type { BaseRecord, UUID } from '../../domain/types';
import { writeAudit } from '../audit/auditWriter';
import type { LogbookDb } from '../db/logbookDb';
import { newBaseFields, nowIso, type NewRecord, type RecordPatch } from '../records';

export class RecordNotFoundError extends Error {
  constructor(entityType: string, id: UUID) {
    super(`${entityType} record ${id} was not found`);
    this.name = 'RecordNotFoundError';
  }
}

/**
 * Access to one table. Every write runs in a single transaction together with its audit entry,
 * and reads hide soft-deleted rows.
 */
export class BaseRepository<T extends BaseRecord> {
  constructor(
    protected readonly db: LogbookDb,
    protected readonly table: Table<T, UUID>,
  ) {}

  async getById(id: UUID): Promise<T | undefined> {
    const record = await this.table.get(id);
    return record && record.isDeleted === 0 ? record : undefined;
  }

  async listLive(): Promise<T[]> {
    return this.table.where('isDeleted').equals(0).toArray();
  }

  async create(input: NewRecord<T>): Promise<T> {
    const record = { ...newBaseFields(), ...input } as T;
    await this.db.transaction('rw', [this.table, this.db.auditLogs], async () => {
      await this.table.add(record);
      await writeAudit(this.db, { action: 'create', entityType: this.table.name, entityId: record.id });
    });
    return record;
  }

  async update(id: UUID, patch: RecordPatch<T>): Promise<T> {
    return this.db.transaction('rw', [this.table, this.db.auditLogs], async () => {
      const current = await this.requireLive(id);
      const updated = { ...current, ...patch, updatedAt: nowIso() } as T;
      await this.table.put(updated);
      await writeAudit(this.db, {
        action: 'update',
        entityType: this.table.name,
        entityId: id,
        changedFields: Object.keys(patch),
      });
      return updated;
    });
  }

  async softDelete(id: UUID): Promise<void> {
    await this.db.transaction('rw', [this.table, this.db.auditLogs], async () => {
      const current = await this.requireLive(id);
      const now = nowIso();
      await this.table.put({ ...current, deletedAt: now, isDeleted: 1 as const, updatedAt: now });
      await writeAudit(this.db, { action: 'delete', entityType: this.table.name, entityId: id });
    });
  }

  private async requireLive(id: UUID): Promise<T> {
    const current = await this.table.get(id);
    if (!current || current.isDeleted === 1) throw new RecordNotFoundError(this.table.name, id);
    return current;
  }
}
