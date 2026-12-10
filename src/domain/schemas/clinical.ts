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

export const icuVisitInputSchema = z.object({
  medicalCenterId: z.string().uuid(),
  medicalCenterName: z.string().trim().min(1).max(80),
  unitId: z.string().uuid(),
  visitDate: civilDateSchema,
  patientId: z.string().uuid().optional(),
  clinicalNotes: z.string().trim().max(2000).optional(),
});

export type IcuVisitInput = z.infer<typeof icuVisitInputSchema>;
