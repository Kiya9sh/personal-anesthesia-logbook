import type { BaseRecord, IsoTimestamp } from '../domain/types';
import { LOCAL_OWNER_ID, RECORD_SCHEMA_VERSION } from '../domain/types';

/** Fields a caller supplies when creating a record; the base fields are filled in by the repository. */
export type NewRecord<T extends BaseRecord> = Omit<T, keyof BaseRecord>;
export type RecordPatch<T extends BaseRecord> = Partial<NewRecord<T>>;

export const nowIso = (): IsoTimestamp => new Date().toISOString();

export function newBaseFields(): BaseRecord {
  const now = nowIso();
  return {
    id: crypto.randomUUID(),
    ownerId: LOCAL_OWNER_ID,
    schemaVersion: RECORD_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    isDeleted: 0,
  };
}
