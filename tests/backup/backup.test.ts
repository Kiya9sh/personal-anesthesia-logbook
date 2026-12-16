import { describe, expect, it } from 'vitest';
import { BaseRepository } from '../../src/data/repositories/baseRepository';
import { IcuVisitRepository } from '../../src/data/repositories/icuVisitRepository';
import { MedicalCenterRepository } from '../../src/data/repositories/medicalCenterRepository';
import { fromBase64, toBase64 } from '../../src/services/backup/crypto';
import {
  BackupError,
  INVALID_CONTENTS,
  NEWER_BACKUP,
  NOT_A_BACKUP,
  WRONG_PASSPHRASE,
} from '../../src/services/backup/envelope';
import { createBackup, createJsonBackup, readBackup, restoreBackup, sealBackup } from '../../src/services/backup/backup';
import { BACKUP_STORES, type StoredRow } from '../../src/services/backup/stores';
import { createCenterWithUnit, ICU_UNIT_ID } from '../fixtures';
import { openTestDb } from '../helpers';

const PASSPHRASE = 'correct horse battery';

describe('backup store list', () => {
  it('matches the database tables, so no store is left out of a backup', async () => {
    const db = await openTestDb();
    expect([...BACKUP_STORES].sort()).toEqual(db.tables.map((table) => table.name).sort());
  });
});

describe('portable JSON backup', () => {
  it('exports readable JSON and restores all records without a passphrase', async () => {
    const source = await openTestDb();
    const center = await createCenterWithUnit(source, 'Central Hospital');
    const patient = await new BaseRepository(source, source.patients).create({ name: 'Test Patient' });
    await new IcuVisitRepository(source).createVisit({
      medicalCenterId: center.id,
      unitId: ICU_UNIT_ID,
      visitDate: '2025-03-01',
      patientId: patient.id,
    });

    const text = await createJsonBackup(source, '0.1.0');
    expect(text).toContain('Test Patient');
    expect(text).toContain('Central Hospital');

    const target = await openTestDb();
    const opened = await readBackup(text);
    await restoreBackup(target, opened.stores, 'replace');

    expect(await target.icuVisits.count()).toBe(1);
    expect(await target.patients.count()).toBe(1);
    expect((await target.medicalCenters.toArray())[0]?.name).toBe('Central Hospital');
  });

  it('rejects invalid JSON backup contents before restore', async () => {
    const source = await openTestDb();
    const text = await createJsonBackup(source, '0.1.0');
    const invalid = JSON.parse(text) as { stores: { patients: unknown[] } };
    invalid.stores.patients = [{}];

    await expect(readBackup(JSON.stringify(invalid))).rejects.toThrow(INVALID_CONTENTS);
  });
});

describe('encrypted backup', () => {
  it('restores every store into an empty database and never writes plain text into the file', async () => {
    const source = await openTestDb();
    const center = await createCenterWithUnit(source, 'Central Hospital');
    const patient = await new BaseRepository(source, source.patients).create({ name: 'Test Patient' });
    await new IcuVisitRepository(source).createVisit({
      medicalCenterId: center.id,
      unitId: ICU_UNIT_ID,
      visitDate: '2025-03-01',
      patientId: patient.id,
    });
    const text = await createBackup(source, PASSPHRASE, '0.1.0');
    expect(text).not.toContain('Test Patient');
    expect(text).not.toContain('Central Hospital');

    const target = await openTestDb();
    const opened = await readBackup(text, PASSPHRASE);
    await restoreBackup(target, opened.stores, 'replace');

    expect(await target.icuVisits.count()).toBe(1);
    expect(await target.patients.count()).toBe(1);
    expect((await target.medicalCenters.toArray())[0]?.name).toBe('Central Hospital');
    expect(await target.procedureTypes.count()).toBe(await source.procedureTypes.count());
  });

  it('refuses the wrong passphrase with the generic message', async () => {
    const db = await openTestDb();
    const text = await createBackup(db, PASSPHRASE, '0.1.0');

    await expect(readBackup(text, 'a different passphrase')).rejects.toThrow(WRONG_PASSPHRASE);
  });

  it('refuses a file whose header was altered after it was written', async () => {
    const db = await openTestDb();
    const text = await createBackup(db, PASSPHRASE, '0.1.0');
    const edited = JSON.parse(text) as { appVersion: string };
    edited.appVersion = '9.9.9';

    await expect(readBackup(JSON.stringify(edited), PASSPHRASE)).rejects.toThrow(WRONG_PASSPHRASE);
  });

  it('refuses a file whose ciphertext was altered by one bit', async () => {
    const db = await openTestDb();
    const text = await createBackup(db, PASSPHRASE, '0.1.0');
    const envelope = JSON.parse(text) as { ciphertextB64: string };
    const bytes = fromBase64(envelope.ciphertextB64);
    bytes[0] = (bytes[0] ?? 0) ^ 1;
    envelope.ciphertextB64 = toBase64(bytes);

    await expect(readBackup(JSON.stringify(envelope), PASSPHRASE)).rejects.toThrow(WRONG_PASSPHRASE);
  });

  it('refuses a passphrase shorter than the minimum', async () => {
    const db = await openTestDb();

    await expect(createBackup(db, 'too short', '0.1.0')).rejects.toBeInstanceOf(BackupError);
  });

  it('refuses a file that is not a backup, and one made by a newer schema', async () => {
    const db = await openTestDb();
    await expect(readBackup('{"hello":1}', PASSPHRASE)).rejects.toThrow(NOT_A_BACKUP);

    const text = await createBackup(db, PASSPHRASE, '0.1.0');
    const newer = JSON.parse(text) as { schemaVersion: number };
    newer.schemaVersion = 999;
    await expect(readBackup(JSON.stringify(newer), PASSPHRASE)).rejects.toThrow(NEWER_BACKUP);
  });

  it('refuses correctly sealed contents that do not match the schema, and writes nothing', async () => {
    const db = await openTestDb();
    const text = await createBackup(db, PASSPHRASE, '0.1.0');
    const opened = await readBackup(text, PASSPHRASE);
    const broken = { medicalCenterId: 'no-id-here' } as unknown as StoredRow;
    opened.stores.medicalCenters.push(broken);
    const sealed = await sealBackup(opened.stores, PASSPHRASE, '0.1.0');

    await expect(readBackup(sealed, PASSPHRASE)).rejects.toThrow(INVALID_CONTENTS);
    expect(await db.medicalCenters.count()).toBe(0);
  });

  it('merge keeps the newer copy of a record: an older backup does not overwrite a later rename', async () => {
    const db = await openTestDb();
    const center = await createCenterWithUnit(db, 'Old Name');
    const older = await createBackup(db, PASSPHRASE, '0.1.0');
    await new MedicalCenterRepository(db).rename(center.id, 'New Name');
    const newer = await createBackup(db, PASSPHRASE, '0.1.0');

    await restoreBackup(db, (await readBackup(older, PASSPHRASE)).stores, 'merge');
    expect((await db.medicalCenters.get(center.id))?.name).toBe('New Name');

    await restoreBackup(db, (await readBackup(older, PASSPHRASE)).stores, 'replace');
    expect((await db.medicalCenters.get(center.id))?.name).toBe('Old Name');

    await restoreBackup(db, (await readBackup(newer, PASSPHRASE)).stores, 'merge');
    expect((await db.medicalCenters.get(center.id))?.name).toBe('New Name');
  });
});
