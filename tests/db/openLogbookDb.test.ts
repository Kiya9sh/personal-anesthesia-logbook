import { describe, expect, it } from 'vitest';
import { openLogbookDb, UnsupportedDatabaseVersionError } from '../../src/data/db/openLogbookDb';
import { BaseRepository } from '../../src/data/repositories/baseRepository';
import { openTestDb, uniqueDbName } from '../helpers';

const STORES = [
  'medicalCenters',
  'patients',
  'procedureTypes',
  'anesthesiaTechniques',
  'icuVisits',
  'anesthesiaCases',
  'nonORProcedures',
  'aggregateActivities',
  'appSettings',
  'auditLogs',
  'syncMetadata',
];

describe('openLogbookDb', () => {
  it('creates all eleven stores on first open', async () => {
    const db = await openTestDb();
    expect(db.tables.map((table) => table.name).sort()).toEqual([...STORES].sort());
  });

  it('keeps user records across a close and reopen', async () => {
    const name = uniqueDbName();
    const first = await openTestDb(name);
    const created = await new BaseRepository(first, first.medicalCenters).create({
      name: 'Central Hospital',
      isActive: true,
      sortOrder: 1,
      icuUnits: [],
    });
    first.close();

    const second = await openTestDb(name);
    const found = await new BaseRepository(second, second.medicalCenters).getById(created.id);
    expect(found?.name).toBe('Central Hospital');
  });

  it('refuses a database written by a newer schema version', async () => {
    const name = uniqueDbName();
    // Dexie stores declared version 2 as IndexedDB version 20.
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(name, 20);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
    await expect(openLogbookDb(name)).rejects.toBeInstanceOf(UnsupportedDatabaseVersionError);
  });
});
