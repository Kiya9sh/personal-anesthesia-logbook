import { describe, expect, it, vi } from 'vitest';
import { BaseRepository, RecordNotFoundError } from '../../src/data/repositories/baseRepository';
import { openTestDb } from '../helpers';

const centerInput = { name: 'Central Hospital', isActive: true, sortOrder: 1, icuUnits: [] };

describe('BaseRepository', () => {
  it('creates a record with base fields and one create audit entry', async () => {
    const db = await openTestDb();
    const repo = new BaseRepository(db, db.medicalCenters);

    const created = await repo.create(centerInput);

    expect(created).toMatchObject({ ownerId: 'local', schemaVersion: 1, deletedAt: null, isDeleted: 0 });
    const logs = await db.auditLogs.toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ action: 'create', entityType: 'medicalCenters', entityId: created.id });
  });

  it('audits an update with field names only, never values', async () => {
    const db = await openTestDb();
    const repo = new BaseRepository(db, db.medicalCenters);
    const created = await repo.create(centerInput);

    const updated = await repo.update(created.id, { name: 'Renamed Hospital' });

    expect(updated.name).toBe('Renamed Hospital');
    const logs = await db.auditLogs.toArray();
    const update = logs.find((log) => log.action === 'update');
    expect(update?.changedFields).toEqual(['name']);
    expect(JSON.stringify(logs)).not.toContain('Renamed Hospital');
  });

  it('hides a soft-deleted record from reads but keeps the row', async () => {
    const db = await openTestDb();
    const repo = new BaseRepository(db, db.medicalCenters);
    const created = await repo.create(centerInput);

    await repo.softDelete(created.id);

    expect(await repo.getById(created.id)).toBeUndefined();
    expect(await repo.listLive()).toEqual([]);
    expect(await db.medicalCenters.count()).toBe(1);
    expect((await db.medicalCenters.get(created.id))?.isDeleted).toBe(1);
    const deleteLog = (await db.auditLogs.toArray()).find((log) => log.action === 'delete');
    expect(deleteLog?.entityId).toBe(created.id);
  });

  it('rejects update and delete for a missing or deleted record', async () => {
    const db = await openTestDb();
    const repo = new BaseRepository(db, db.medicalCenters);
    const created = await repo.create(centerInput);

    await expect(repo.update('missing-id', { name: 'x' })).rejects.toBeInstanceOf(RecordNotFoundError);
    await repo.softDelete(created.id);
    await expect(repo.softDelete(created.id)).rejects.toBeInstanceOf(RecordNotFoundError);
  });

  it('rolls back the record when its audit write fails', async () => {
    const db = await openTestDb();
    const repo = new BaseRepository(db, db.medicalCenters);
    vi.spyOn(db.auditLogs, 'add').mockRejectedValueOnce(new Error('disk full'));

    await expect(repo.create(centerInput)).rejects.toThrow('disk full');

    expect(await db.medicalCenters.count()).toBe(0);
  });
});
