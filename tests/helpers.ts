import type { LogbookDb } from '../src/data/db/logbookDb';
import { openLogbookDb } from '../src/data/db/openLogbookDb';

const openedDbs: LogbookDb[] = [];

export function uniqueDbName(): string {
  return `test-logbook-${crypto.randomUUID()}`;
}

export async function openTestDb(name: string = uniqueDbName()): Promise<LogbookDb> {
  const db = await openLogbookDb(name);
  openedDbs.push(db);
  return db;
}

export async function cleanupTestDbs(): Promise<void> {
  const dbs = openedDbs.splice(0);
  // Close everything first: a delete is blocked while another connection to the same name is open.
  for (const db of dbs) db.close();
  for (const db of dbs) await db.delete();
}
