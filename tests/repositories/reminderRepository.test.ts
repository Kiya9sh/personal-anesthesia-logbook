import { describe, expect, it } from 'vitest';
import { ReminderRepository, reminderStatus, sortReminders } from '../../src/data/repositories/reminderRepository';
import { todayCivil } from '../../src/domain/calendar/civilDate';
import { openTestDb } from '../helpers';

const soon = (days: number): string => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

describe('ReminderRepository', () => {
  it('creates an open reminder and audits it', async () => {
    const db = await openTestDb();
    const reminder = await new ReminderRepository(db).createReminder({ reason: 'Check lab result', dueDate: soon(3) });

    expect(reminder).toMatchObject({ reason: 'Check lab result', completedAt: null, isDeleted: 0 });
    expect(await db.auditLogs.where('entityId').equals(reminder.id).count()).toBe(1);
  });

  it('accepts a due date in the future, which a clinical date may not be', async () => {
    const db = await openTestDb();
    await expect(new ReminderRepository(db).createReminder({ reason: 'Wound check', dueDate: soon(30) })).resolves.toBeDefined();
  });

  it('rejects an empty reason and an impossible date', async () => {
    const db = await openTestDb();
    const repo = new ReminderRepository(db);
    await expect(repo.createReminder({ reason: '   ', dueDate: soon(1) })).rejects.toThrow();
    await expect(repo.createReminder({ reason: 'Follow up', dueDate: '2025-02-30' })).rejects.toThrow();
    expect(await db.reminders.count()).toBe(0);
  });

  it('marks a reminder done and reopens it', async () => {
    const db = await openTestDb();
    const repo = new ReminderRepository(db);
    const reminder = await repo.createReminder({ reason: 'Review imaging', dueDate: soon(2) });

    const done = await repo.setCompleted(reminder.id, true);
    expect(done.completedAt).not.toBeNull();
    expect(reminderStatus(done)).toBe('done');

    const reopened = await repo.setCompleted(reminder.id, false);
    expect(reopened.completedAt).toBeNull();
  });

  it('keeps an optional patient and center that exist, and rejects ones that do not', async () => {
    const db = await openTestDb();
    const repo = new ReminderRepository(db);
    const patient = await db.patients.add({
      id: crypto.randomUUID(), ownerId: 'local', schemaVersion: 1,
      createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z', deletedAt: null, isDeleted: 0, name: 'A. Patient',
    } as never);

    const created = await repo.createReminder({ reason: 'Call patient', dueDate: soon(1), patientId: patient as string });
    expect(created.patientId).toBe(patient);

    await expect(repo.createReminder({ reason: 'Ghost', dueDate: soon(1), patientId: crypto.randomUUID() })).rejects.toThrow();
    await expect(repo.createReminder({ reason: 'Ghost', dueDate: soon(1), medicalCenterId: crypto.randomUUID() })).rejects.toThrow();
  });
});

describe('reminder ordering', () => {
  it('puts overdue and soonest first, completed last', () => {
    const base = { ownerId: 'local', schemaVersion: 1, createdAt: '', updatedAt: '', deletedAt: null, isDeleted: 0 as const };
    const today = todayCivil();
    const overdue = { ...base, id: 'a', reason: 'Overdue', dueDate: '2025-01-01', completedAt: null } as never;
    const todayItem = { ...base, id: 'b', reason: 'Today', dueDate: today, completedAt: null } as never;
    const later = { ...base, id: 'c', reason: 'Later', dueDate: '2099-01-01', completedAt: null } as never;
    const done = { ...base, id: 'd', reason: 'Done', dueDate: '2025-01-01', completedAt: '2025-02-01T00:00:00.000Z' } as never;

    expect(sortReminders([done, later, todayItem, overdue]).map((item) => item.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(reminderStatus(overdue)).toBe('overdue');
    expect(reminderStatus(todayItem)).toBe('today');
    expect(reminderStatus(later)).toBe('upcoming');
  });
});