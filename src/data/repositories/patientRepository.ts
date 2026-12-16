import { z } from 'zod';
import type { Patient } from '../../domain/types';
import type { LogbookDb } from '../db/logbookDb';
import { BaseRepository } from './baseRepository';

const patientInputSchema = z.object({
  name: z.string().trim().max(120).optional(),
  pastMedicalHistory: z.string().trim().max(2000).optional(),
  events: z.string().trim().max(2000).optional(),
}).transform((value) => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== '')) as {
  name?: string; pastMedicalHistory?: string; events?: string;
});

export class PatientRepository extends BaseRepository<Patient> {
  constructor(db: LogbookDb) {
    super(db, db.patients);
  }

  async createPatient(input: unknown): Promise<Patient> {
    return this.create(patientInputSchema.parse(input));
  }

  async updatePatient(id: string, input: unknown): Promise<Patient> {
    return this.update(id, patientInputSchema.parse(input));
  }
}
