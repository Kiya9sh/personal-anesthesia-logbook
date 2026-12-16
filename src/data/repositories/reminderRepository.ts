import { normalizeReminderInput, reminderInputSchema } from '../../domain/schemas/reminder';
import { todayCivil } from '../../domain/calendar/civilDate';
import type { Reminder, UUID } from '../../domain/types';
import { writeAudit } from '../audit/auditWriter';
import type { LogbookDb } from '../db/logbookDb';
import { newBaseFields, nowIso } from '../records';
import { BaseRepository, RecordNotFoundError } from './baseRepository';
import { requireLiveCenter, requireLivePatient } from './references';

export class ReminderRepository extends BaseRepository<Reminder> {
  constructor(db: LogbookDb) {
    super(db, db.reminders);
  }

  private async assertReferences(input: { patientId?: UUID; medicalCenterId?: UUID }): Promise<void> {
    if (input.patientId !== undefined) await requireLivePatient(this.db, input.patientId);
    if (input.medicalCenterId !== undefined) await requireLiveCenter(this.db, input.medicalCenterId);
  }

  async createReminder(rawInput: unknown): Promise<Reminder> {
    const input = reminderInputSchema.parse(normalizeReminderInput(rawInput));
    return this.db.transaction(
      'rw',
      [this.db.patients, this.db.medicalCenters, this.db.reminders, this.db.auditLogs],
      async () => {
        await this.assertReferences(input);
        const record: Reminder = { ...newBaseFields(), ...input, completedAt: null };
        await this.db.reminders.add(record);
        await writeAudit(this.db, { action: 'create', entityType: 'reminders', entityId: record.id });
        return record;
      },
    );
  }

  async updateReminder(id: UUID, rawInput: unknown): Promise<Reminder> {
    const input = reminderInputSchema.parse(normalizeReminderInput(rawInput));
    return this.db.transaction(
      'rw',
      [this.db.patients, this.db.medicalCenters, this.db.reminders, this.db.auditLogs],
      async () => {
        const current = await this.db.reminders.get(id);
        if (!current || current.isDeleted === 1) throw new RecordNotFoundError('reminders', id);
        await this.assertReferences(input);
        const updated: Reminder = { ...current, ...input, updatedAt: nowIso() };
        await this.db.reminders.put(updated);
        await writeAudit(this.db, {
          action: 'update',
          entityType: 'reminders',
          entityId: id,
          changedFields: Object.keys(input),
        });
        return updated;
      },
    );
  }

  /** Marks a reminder done, or puts it back on the list. */
  async setCompleted(id: UUID, done: boolean): Promise<Reminder> {
    return this.db.transaction('rw', [this.db.reminders, this.db.auditLogs], async () => {
      const current = await this.db.reminders.get(id);
      if (!current || current.isDeleted === 1) throw new RecordNotFoundError('reminders', id);
      const updated: Reminder = {
        ...current,
        completedAt: done ? nowIso() : null,
        updatedAt: nowIso(),
      };
      await this.db.reminders.put(updated);
      await writeAudit(this.db, {
        action: 'update',
        entityType: 'reminders',
        entityId: id,
        changedFields: ['completedAt'],
      });
      return updated;
    });
  }
}

export type ReminderStatus = 'overdue' | 'today' | 'upcoming';

export function reminderStatus(reminder: Reminder, today: string = todayCivil()): ReminderStatus | 'done' {
  if (reminder.completedAt !== null) return 'done';
  if (reminder.dueDate < today) return 'overdue';
  if (reminder.dueDate === today) return 'today';
  return 'upcoming';
}

/** Open reminders first, soonest due date first; completed ones last, most recently completed first. */
export function sortReminders(reminders: Reminder[]): Reminder[] {
  return [...reminders].sort((a, b) => {
    const aDone = a.completedAt !== null;
    const bDone = b.completedAt !== null;
    if (aDone !== bDone) return aDone ? 1 : -1;
    if (aDone && bDone) return (b.completedAt ?? '').localeCompare(a.completedAt ?? '');
    return a.dueDate.localeCompare(b.dueDate);
  });
}