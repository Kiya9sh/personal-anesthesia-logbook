import type { Table } from 'dexie';
import type { LogbookDb } from '../../data/db/logbookDb';

/** Every store, in the order backups write them. A test keeps this list in step with LogbookDb. */
export const BACKUP_STORES = [
  'medicalCenters',
  'patients',
  'procedureTypes',
  'anesthesiaTechniques',
  'icuVisits',
  'anesthesiaCases',
  'nonORProcedures',
  'aggregateActivities',
  'reminders',
  'appSettings',
  'auditLogs',
  'syncMetadata',
] as const;

export type BackupStoreName = (typeof BACKUP_STORES)[number];

/** A stored record as it appears in a backup. Restore relies only on its id and, when present, its updatedAt. */
export interface StoredRow {
  id: string;
  [field: string]: unknown;
}

export function tableOf(db: LogbookDb, name: BackupStoreName): Table<StoredRow, string> {
  return db.table(name) as Table<StoredRow, string>;
}
