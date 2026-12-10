import { DB_NAME, LogbookDb, SCHEMA_VERSION } from './logbookDb';
import { ensureBuiltIns } from './seed';

export class UnsupportedDatabaseVersionError extends Error {
  constructor() {
    super('The stored logbook database was written by a newer version of the app.');
    this.name = 'UnsupportedDatabaseVersionError';
  }
}

/** IndexedDB stores Dexie's declared version multiplied by 10. */
const toIdbVersion = (version: number): number => Math.round(version * 10);

/**
 * Checks the installed version without opening the database, so a newer database is never
 * touched. indexedDB.databases() is unavailable in some older browsers; there the check is skipped
 * and Dexie's own version check applies.
 */
async function assertNotNewerThanSupported(name: string): Promise<void> {
  if (typeof indexedDB.databases !== 'function') return;
  const installed = (await indexedDB.databases()).find((info) => info.name === name);
  if (installed?.version !== undefined && installed.version > toIdbVersion(SCHEMA_VERSION)) {
    throw new UnsupportedDatabaseVersionError();
  }
}

export async function openLogbookDb(name: string = DB_NAME): Promise<LogbookDb> {
  await assertNotNewerThanSupported(name);
  const db = new LogbookDb(name);
  try {
    await db.open();
  } catch (error) {
    db.close();
    if (error instanceof Error && error.name === 'VersionError') throw new UnsupportedDatabaseVersionError();
    throw error;
  }
  await ensureBuiltIns(db);
  return db;
}
