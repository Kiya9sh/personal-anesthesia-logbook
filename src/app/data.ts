import { SCHEMA_VERSION, type LogbookDb } from '../data/db/logbookDb';
import { ensureBuiltIns } from '../data/db/seed';
import { writeAudit } from '../data/audit/auditWriter';
import { nowIso } from '../data/records';
import type {
  AggregateActivity, AnesthesiaCase, AnesthesiaTechnique, AppSettings, ICUVisit, MedicalCenter,
  NonORProcedure, Patient, ProcedureType, Reminder,
} from '../domain/types';

export interface AppData {
  centers: MedicalCenter[];
  patients: Patient[];
  procedures: ProcedureType[];
  techniques: AnesthesiaTechnique[];
  icuVisits: ICUVisit[];
  anesthesiaCases: AnesthesiaCase[];
  nonORProcedures: NonORProcedure[];
  aggregates: AggregateActivity[];
  reminders: Reminder[];
  settings: AppSettings;
}

export function defaultSettings(): AppSettings {
  return {
    id: 'app', schemaVersion: SCHEMA_VERSION, language: 'en', calendar: 'jalali', theme: 'system',
    backupReminderDays: 30, auditRetentionDays: 365, updatedAt: nowIso(),
  };
}

export async function ensureAppSettings(db: LogbookDb): Promise<AppSettings> {
  const current = await db.appSettings.get('app');
  if (current) return current;
  const initial = defaultSettings();
  await db.appSettings.put(initial);
  return initial;
}

export async function loadAppData(db: LogbookDb): Promise<AppData> {
  const [centers, patients, procedures, techniques, icuVisits, anesthesiaCases, nonORProcedures, aggregates, reminders, settings] = await Promise.all([
    db.medicalCenters.where('isDeleted').equals(0).toArray(),
    db.patients.where('isDeleted').equals(0).toArray(),
    db.procedureTypes.where('isDeleted').equals(0).toArray(),
    db.anesthesiaTechniques.where('isDeleted').equals(0).toArray(),
    db.icuVisits.where('isDeleted').equals(0).toArray(),
    db.anesthesiaCases.where('isDeleted').equals(0).toArray(),
    db.nonORProcedures.where('isDeleted').equals(0).toArray(),
    db.aggregateActivities.where('isDeleted').equals(0).toArray(),
    db.reminders.where('isDeleted').equals(0).toArray(),
    ensureAppSettings(db),
  ]);
  return { centers, patients, procedures, techniques, icuVisits, anesthesiaCases, nonORProcedures, aggregates, reminders, settings };
}

export async function saveSettings(db: LogbookDb, patch: Partial<Omit<AppSettings, 'id' | 'schemaVersion' | 'updatedAt'>>): Promise<AppSettings> {
  return db.transaction('rw', [db.appSettings, db.auditLogs], async () => {
    const current = (await db.appSettings.get('app')) ?? defaultSettings();
    const updated = { ...current, ...patch, updatedAt: nowIso() };
    await db.appSettings.put(updated);
    await writeAudit(db, { action: 'settings', entityType: 'appSettings', changedFields: Object.keys(patch) });
    return updated;
  });
}

export async function wipeLocalData(db: LogbookDb): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
    await writeAudit(db, { action: 'wipe', entityType: 'localData' });
  });
  await ensureBuiltIns(db);
  await ensureAppSettings(db);
}
