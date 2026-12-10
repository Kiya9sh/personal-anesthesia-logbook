import { describe, expect, it } from 'vitest';
import {
  AggregateActivityRepository,
  DuplicateAggregateError,
} from '../../src/data/repositories/aggregateActivityRepository';
import { BaseRepository } from '../../src/data/repositories/baseRepository';
import { InvalidReferenceError } from '../../src/data/repositories/references';
import { builtInId, createCenterWithUnit, ICU_UNIT_ID } from '../fixtures';
import { openTestDb } from '../helpers';

async function setup() {
  const db = await openTestDb();
  const center = await createCenterWithUnit(db);
  const colonoscopyId = await builtInId(db, 'NON_OR_COLONOSCOPY');
  const repo = new AggregateActivityRepository(db);
  const icu = (overrides: Record<string, unknown> = {}) => ({
    module: 'ICU',
    medicalCenterId: center.id,
    scopeDate: '2025-03-01',
    scopeRefId: ICU_UNIT_ID,
    count: 9,
    ...overrides,
  });
  return { db, repo, center, colonoscopyId, icu };
}

describe('AggregateActivityRepository.createAggregate', () => {
  it('stores an ICU aggregate with its scope key', async () => {
    const { db, repo, center, icu } = await setup();

    const created = await repo.createAggregate(icu());

    expect(created.scopeKey).toBe(`ICU|${center.id}|2025-03-01|${ICU_UNIT_ID}`);
    expect(await db.aggregateActivities.count()).toBe(1);
  });

  it('rejects a second live aggregate for the same scope and allows one after the first is deleted', async () => {
    const { db, repo, icu } = await setup();
    const first = await repo.createAggregate(icu());

    await expect(repo.createAggregate(icu({ count: 3 }))).rejects.toBeInstanceOf(DuplicateAggregateError);

    await new BaseRepository(db, db.aggregateActivities).softDelete(first.id);
    await expect(repo.createAggregate(icu({ count: 3 }))).resolves.toMatchObject({ count: 3 });
  });

  it('rejects an ICU unit that does not belong to the center', async () => {
    const { repo, icu } = await setup();

    await expect(repo.createAggregate(icu({ scopeRefId: crypto.randomUUID() }))).rejects.toBeInstanceOf(
      InvalidReferenceError,
    );
  });

  it('stores a non-OR aggregate against a non-OR procedure type', async () => {
    const { repo, center, colonoscopyId } = await setup();

    const created = await repo.createAggregate({
      module: 'NON_OR',
      medicalCenterId: center.id,
      scopeDate: '2025-03-01',
      scopeRefId: colonoscopyId,
      count: 4,
    });

    expect(created.scopeKey).toContain('NON_OR|');
  });

  it('rejects counts outside 0 to 5000', async () => {
    const { repo, icu } = await setup();

    await expect(repo.createAggregate(icu({ count: -1 }))).rejects.toThrow();
    await expect(repo.createAggregate(icu({ count: 5001 }))).rejects.toThrow();
  });
});
