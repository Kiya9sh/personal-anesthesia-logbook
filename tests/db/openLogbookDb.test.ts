import Dexie from 'dexie';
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
  'reminders',
  'appSettings',
  'auditLogs',
  'syncMetadata',
];

describe('openLogbookDb', () => {
  it('creates all twelve stores on first open', async () => {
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

  it('preserves v1 data while adding the patient-day index in v2', async () => {
    const name = uniqueDbName();
    const legacy = new Dexie(name);
    legacy.version(1).stores({
      medicalCenters: 'id, ownerId, isDeleted, sortOrder',
      patients: 'id, ownerId, isDeleted',
      procedureTypes: 'id, ownerId, kind, parentId, builtInKey, isDeleted',
      anesthesiaTechniques: 'id, ownerId, key, isDeleted',
      icuVisits: 'id, ownerId, medicalCenterId, patientId, [isDeleted+visitDate], [medicalCenterId+visitDate], [medicalCenterId+visitDate+patientId]',
      anesthesiaCases: 'id, ownerId, medicalCenterId, specialtyId, patientId, *techniqueIds, [isDeleted+caseDate], [medicalCenterId+caseDate]',
      nonORProcedures: 'id, ownerId, medicalCenterId, procedureTypeId, patientId, *techniqueIds, [isDeleted+caseDate], [procedureTypeId+caseDate], [medicalCenterId+caseDate]',
      aggregateActivities: 'id, ownerId, medicalCenterId, scopeKey, [isDeleted+scopeDate], [module+medicalCenterId+scopeDate]',
      appSettings: 'id', auditLogs: 'id, ownerId, occurredAt, entityType, entityId', syncMetadata: 'id',
    });
    await legacy.open();
    const id = crypto.randomUUID();
    await legacy.table('icuVisits').add({ id, visitDate: '2025-03-01', isDeleted: 0 });
    legacy.close();

    const current = await openLogbookDb(name);
    expect(await current.icuVisits.get(id)).toMatchObject({ visitDate: '2025-03-01' });
    expect(current.icuVisits.schema.indexes.some((index) => index.name === '[visitDate+patientId]')).toBe(true);
    current.close();
  });

  it('refuses a database written by a newer schema version', async () => {
    const name = uniqueDbName();
    // Dexie stores declared version 4 as IndexedDB version 40.
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open(name, 40);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
      request.onerror = () => reject(request.error);
    });
    await expect(openLogbookDb(name)).rejects.toBeInstanceOf(UnsupportedDatabaseVersionError);
  });
});
