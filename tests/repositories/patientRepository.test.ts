import { describe, expect, it } from 'vitest';
import { PatientRepository } from '../../src/data/repositories/patientRepository';
import { openTestDb } from '../helpers';

describe('PatientRepository', () => {
  it('creates optional patient details and audits the record', async () => {
    const db = await openTestDb();
    const patient = await new PatientRepository(db).createPatient({ name: 'A. Patient', pastMedicalHistory: 'Asthma', events: '' });
    expect(patient).toMatchObject({ name: 'A. Patient', pastMedicalHistory: 'Asthma', isDeleted: 0 });
    expect(await db.auditLogs.where('entityId').equals(patient.id).count()).toBe(1);
  });

  it('rejects overlong patient notes without writing a row', async () => {
    const db = await openTestDb();
    await expect(new PatientRepository(db).createPatient({ events: 'x'.repeat(2001) })).rejects.toThrow();
    expect(await db.patients.count()).toBe(0);
  });
});
