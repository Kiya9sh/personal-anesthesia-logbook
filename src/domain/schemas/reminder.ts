import { z } from 'zod';

/**
 * A reminder's due date is any real day from 2000 on, including one in the future, so the clinical
 * date rule (which forbids future days) is not used here.
 */
const dueDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number) as [number, number, number];
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    );
  }, 'Date does not exist')
  .refine((value) => value >= '2000-01-01', 'Date is before 2000-01-01');

export const reminderInputSchema = z.object({
  patientId: z.string().uuid().optional(),
  medicalCenterId: z.string().uuid().optional(),
  dueDate: dueDateSchema,
  reason: z.string().trim().min(1, 'Describe what to follow up').max(200),
  notes: z.string().trim().max(2000).optional(),
  sourceKind: z.enum(['icu', 'or', 'nonOr']).optional(),
  sourceId: z.string().uuid().optional(),
});

export type ReminderInput = z.infer<typeof reminderInputSchema>;

/** The empty-string fields a plain form or select produces are dropped, so they read as "not set". */
export function normalizeReminderInput(input: unknown): unknown {
  if (typeof input !== 'object' || input === null) return input;
  const entries = Object.entries(input as Record<string, unknown>).filter(
    ([, value]) => value !== '' && value !== undefined,
  );
  return Object.fromEntries(entries);
}