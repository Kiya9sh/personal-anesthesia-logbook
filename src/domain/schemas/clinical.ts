import { z } from 'zod';
import { isRealCivilDate, todayCivil } from '../calendar/civilDate';

const EARLIEST_CIVIL_DATE = '2000-01-01';

/** A clinical day: 'YYYY-MM-DD', a real date, not before 2000 and not in the future. */
export const civilDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
  .refine(isRealCivilDate, 'Date does not exist')
  .refine((value) => value >= EARLIEST_CIVIL_DATE, 'Date is before 2000-01-01')
  .refine((value) => value <= todayCivil(), 'Date is in the future');

export const medicalCenterNameSchema = z.string().trim().min(1).max(80);

/** Optional demographics: an entry may be recorded without them, as before. */
const patientAgeSchema = z.number().int().min(0).max(130);
const patientSexSchema = z.enum(['female', 'male', 'other']);

export const icuVisitInputSchema = z.object({
  medicalCenterId: z.string().uuid(),
  unitId: z.string().uuid(),
  visitDate: civilDateSchema,
  patientId: z.string().uuid().optional(),
  patientAgeYears: patientAgeSchema.optional(),
  patientSex: patientSexSchema.optional(),
  clinicalNotes: z.string().trim().max(2000).optional(),
});

export type IcuVisitInput = z.infer<typeof icuVisitInputSchema>;

const asaClassSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]);
const durationSchema = z.number().int().min(1).max(1440);
const techniqueIdsSchema = z.array(z.string().uuid()).transform((ids) => [...new Set(ids)]);

export const anesthesiaCaseInputSchema = z
  .object({
    medicalCenterId: z.string().uuid(),
    caseDate: civilDateSchema,
    patientId: z.string().uuid().optional(),
    patientAgeYears: patientAgeSchema.optional(),
    patientSex: patientSexSchema.optional(),
    specialtyId: z.string().uuid(),
    procedureTypeId: z.string().uuid().optional(),
    procedureText: z.string().trim().min(1).max(200).optional(),
    techniqueIds: techniqueIdsSchema.refine((ids) => ids.length > 0, 'Select at least one technique'),
    asaClass: asaClassSchema,
    urgency: z.enum(['elective', 'emergency']),
    durationMinutes: durationSchema.optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .refine((value) => value.procedureTypeId !== undefined || value.procedureText !== undefined, {
    message: 'Choose a procedure from the list or describe it',
    path: ['procedureText'],
  });

export const nonORProcedureInputSchema = z.object({
  medicalCenterId: z.string().uuid(),
  procedureTypeId: z.string().uuid(),
  caseDate: civilDateSchema,
  patientId: z.string().uuid().optional(),
  patientAgeYears: patientAgeSchema.optional(),
  patientSex: patientSexSchema.optional(),
  techniqueIds: techniqueIdsSchema.optional(),
  asaClass: asaClassSchema.optional(),
  durationMinutes: durationSchema.optional(),
  notes: z.string().trim().max(2000).optional(),
});

/** Patients for one scope who were not entered individually (rule R3). */
export const aggregateInputSchema = z.object({
  module: z.enum(['ICU', 'NON_OR']),
  medicalCenterId: z.string().uuid(),
  scopeDate: civilDateSchema,
  scopeRefId: z.string().uuid(),
  count: z.number().int().min(0).max(5000),
  patientAgeYears: patientAgeSchema.optional(),
  patientSex: patientSexSchema.optional(),
  notes: z.string().trim().max(2000).optional(),
});
