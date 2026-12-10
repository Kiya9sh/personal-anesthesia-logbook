import { LOCAL_OWNER_ID, RECORD_SCHEMA_VERSION, type AuditAction, type UUID } from '../../domain/types';
import type { LogbookDb } from '../db/logbookDb';
import { nowIso } from '../records';

export interface AuditEntry {
  action: AuditAction;
  entityType: string;
  entityId?: UUID;
  /** Field names only. Values are never logged. */
  changedFields?: string[];
}

/** Must run inside a transaction that includes db.auditLogs, so the entry commits with its change. */
export async function writeAudit(db: LogbookDb, entry: AuditEntry): Promise<void> {
  await db.auditLogs.add({
    id: crypto.randomUUID(),
    ownerId: LOCAL_OWNER_ID,
    schemaVersion: RECORD_SCHEMA_VERSION,
    occurredAt: nowIso(),
    ...entry,
  });
}
