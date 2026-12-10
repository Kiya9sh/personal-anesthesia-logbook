import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_NON_OR_PROCEDURES,
  BUILT_IN_OR_SPECIALTIES,
  BUILT_IN_TECHNIQUES,
} from '../../src/data/db/seed';
import { BaseRepository } from '../../src/data/repositories/baseRepository';
import { openTestDb, uniqueDbName } from '../helpers';

describe('built-in catalogs', () => {
  it('seeds every built-in entry once', async () => {
    const db = await openTestDb();
    expect(await db.procedureTypes.where('kind').equals('NON_OR').count()).toBe(BUILT_IN_NON_OR_PROCEDURES.length);
    expect(await db.procedureTypes.where('kind').equals('OR_SPECIALTY').count()).toBe(
      BUILT_IN_OR_SPECIALTIES.length,
    );
    expect(await db.anesthesiaTechniques.count()).toBe(BUILT_IN_TECHNIQUES.length);
  });

  it('neither duplicates nor revives a built-in the user deleted', async () => {
    const name = uniqueDbName();
    const first = await openTestDb(name);
    const endoscopy = await first.procedureTypes.where('builtInKey').equals('NON_OR_ENDOSCOPY').first();
    if (!endoscopy) throw new Error('NON_OR_ENDOSCOPY is not seeded');
    await new BaseRepository(first, first.procedureTypes).softDelete(endoscopy.id);
    first.close();

    const second = await openTestDb(name);
    const rows = await second.procedureTypes.where('builtInKey').equals('NON_OR_ENDOSCOPY').toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.isDeleted).toBe(1);
    expect(await second.procedureTypes.where('kind').equals('NON_OR').count()).toBe(
      BUILT_IN_NON_OR_PROCEDURES.length,
    );
  });
});
