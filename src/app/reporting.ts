import type { AppData } from './data';
import type { CivilDate, LocalizedName } from '../domain/types';
import { computeActivity, type ActivitySource } from '../domain/statistics/activity';
import { toReportTable, type ReportGroup, type ReportTable } from '../domain/reports/period';

export function activitySource(data: AppData): ActivitySource {
  return {
    individual: [
      ...data.icuVisits.map((row) => ({ kind: 'ICU' as const, medicalCenterId: row.medicalCenterId, date: row.visitDate, isDeleted: row.isDeleted })),
      ...data.anesthesiaCases.map((row) => ({ kind: 'OR' as const, medicalCenterId: row.medicalCenterId, date: row.caseDate, isDeleted: row.isDeleted })),
      ...data.nonORProcedures.map((row) => ({ kind: 'NON_OR' as const, medicalCenterId: row.medicalCenterId, date: row.caseDate, isDeleted: row.isDeleted })),
    ],
    aggregates: data.aggregates.map((row) => ({ module: row.module, medicalCenterId: row.medicalCenterId, date: row.scopeDate, count: row.count, isDeleted: row.isDeleted })),
  };
}

export function totalsFor(data: AppData, from: CivilDate, to: CivilDate, medicalCenterId?: string) {
  return computeActivity(activitySource(data), { from, to, ...(medicalCenterId ? { medicalCenterId } : {}) });
}

function localName(name: LocalizedName | undefined, language: string): string | undefined {
  if (!name) return undefined;
  return language === 'fa' ? name.fa ?? name.en : name.en;
}

export function groupedReport(data: AppData, from: CivilDate, to: CivilDate, group: ReportGroup, medicalCenterId?: string, language = 'en'): ReportTable {
  const counts = new Map<string, { label: string; count: number }>();
  const add = (key: string, label: string, count = 1) => {
    const row = counts.get(key) ?? { label, count: 0 };
    row.count += count;
    counts.set(key, row);
  };
  const centerName = (id: string, snapshot: string) => data.centers.find((center) => center.id === id)?.name ?? snapshot;
  const matches = (date: string, centerId: string) => date >= from && date <= to && (!medicalCenterId || centerId === medicalCenterId);

  if (group === 'medicalCenter') {
    for (const row of data.icuVisits) if (matches(row.visitDate, row.medicalCenterId)) add(row.medicalCenterId, centerName(row.medicalCenterId, row.medicalCenterName));
    for (const row of data.anesthesiaCases) if (matches(row.caseDate, row.medicalCenterId)) add(row.medicalCenterId, centerName(row.medicalCenterId, row.medicalCenterName));
    for (const row of data.nonORProcedures) if (matches(row.caseDate, row.medicalCenterId)) add(row.medicalCenterId, centerName(row.medicalCenterId, row.medicalCenterName));
    for (const row of data.aggregates) if (matches(row.scopeDate, row.medicalCenterId)) add(row.medicalCenterId, data.centers.find((center) => center.id === row.medicalCenterId)?.name ?? row.medicalCenterId, row.count);
  } else if (group === 'procedure') {
    for (const row of data.icuVisits) {
      if (!matches(row.visitDate, row.medicalCenterId)) continue;
      const unit = data.centers.flatMap((center) => center.icuUnits).find((item) => item.id === row.unitId);
      add(`ICU-${row.unitId}`, `ICU · ${unit?.name ?? 'Unit'}`);
    }
    for (const row of data.aggregates) {
      if (row.module !== 'ICU' || !matches(row.scopeDate, row.medicalCenterId)) continue;
      const unit = data.centers.flatMap((center) => center.icuUnits).find((item) => item.id === row.scopeRefId);
      add(`ICU-${row.scopeRefId}`, `ICU · ${unit?.name ?? 'Unit'}`, row.count);
    }
    for (const row of data.anesthesiaCases) {
      if (!matches(row.caseDate, row.medicalCenterId)) continue;
      const procedure = data.procedures.find((item) => item.id === row.procedureTypeId);
      const key = row.procedureTypeId ?? row.procedureText ?? row.id;
      add(key, localName(procedure?.name, language) ?? row.procedureText ?? 'OR case');
    }
    for (const row of data.nonORProcedures) {
      if (!matches(row.caseDate, row.medicalCenterId)) continue;
      const procedure = data.procedures.find((item) => item.id === row.procedureTypeId);
      add(row.procedureTypeId, localName(procedure?.name, language) ?? 'Non-OR procedure');
    }
    for (const row of data.aggregates) {
      if (row.module !== 'NON_OR' || !matches(row.scopeDate, row.medicalCenterId)) continue;
      const procedure = data.procedures.find((item) => item.id === row.scopeRefId);
      add(row.scopeRefId, localName(procedure?.name, language) ?? 'Non-OR procedure', row.count);
    }
  } else {
    for (const row of data.anesthesiaCases) {
      if (!matches(row.caseDate, row.medicalCenterId)) continue;
      for (const id of row.techniqueIds) {
        const technique = data.techniques.find((item) => item.id === id);
        add(id, localName(technique?.name, language) ?? 'Anesthesia technique');
      }
    }
    for (const row of data.nonORProcedures) {
      if (!matches(row.caseDate, row.medicalCenterId)) continue;
      for (const id of row.techniqueIds ?? []) {
        const technique = data.techniques.find((item) => item.id === id);
        add(id, localName(technique?.name, language) ?? 'Anesthesia technique');
      }
    }
  }

  const rows = [...counts.entries()].map(([key, value]) => ({ key, label: value.label, count: value.count }));
  return toReportTable(`${group} report · ${from} – ${to}`, group, rows);
}
