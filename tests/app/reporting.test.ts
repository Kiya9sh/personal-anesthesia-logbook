import { describe, expect, it } from 'vitest';
import { defaultSettings, type AppData } from '../../src/app/data';
import { groupedReport, totalsFor } from '../../src/app/reporting';
import { LOCAL_OWNER_ID, RECORD_SCHEMA_VERSION } from '../../src/domain/types';

const base = () => ({ id: crypto.randomUUID(), ownerId: LOCAL_OWNER_ID, schemaVersion: RECORD_SCHEMA_VERSION, createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z', deletedAt: null, isDeleted: 0 as const });

function data(): AppData {
  const center = { ...base(), name: 'Central', isActive: true, sortOrder: 1, icuUnits: [{ id: crypto.randomUUID(), name: 'ICU 1', isActive: true }] };
  const unitId = center.icuUnits[0]!.id;
  return {
    centers: [center], patients: [], procedures: [], techniques: [],
    icuVisits: [{ ...base(), medicalCenterId: center.id, medicalCenterName: center.name, unitId, visitDate: '2025-04-02' }],
    anesthesiaCases: [], nonORProcedures: [],
    aggregates: [{ ...base(), module: 'ICU', medicalCenterId: center.id, scopeDate: '2025-04-02', scopeRefId: unitId, scopeKey: 'icu', count: 4 }],
    reminders: [],
    settings: defaultSettings(),
  };
}

describe('app reports', () => {
  it('adds aggregate counts to individual counts for a filtered period', () => {
    const totals = totalsFor(data(), '2025-04-01', '2025-04-30');
    expect(totals.effective.ICU).toBe(5);
    expect(totals.effective.OR).toBe(0);
  });

  it('includes additive aggregate counts in medical-center reports', () => {
    const report = groupedReport(data(), '2025-04-01', '2025-04-30', 'medicalCenter');
    expect(report.rows).toEqual([['Central', 5]]);
  });
});
