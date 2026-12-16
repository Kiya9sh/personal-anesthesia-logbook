import Dexie, { type Table } from 'dexie';
import type {
  AggregateActivity,
  AnesthesiaCase,
  AnesthesiaTechnique,
  AppSettings,
  AuditLog,
  ICUVisit,
  MedicalCenter,
  NonORProcedure,
  Patient,
  ProcedureType,
  Reminder,
  SyncMetadata,
  UUID,
} from '../../domain/types';

export const DB_NAME = 'personal-anesthesia-logbook';

/** Version of the IndexedDB schema. Each change adds a new version block; old blocks are never edited. */
export const SCHEMA_VERSION = 3;

export class LogbookDb extends Dexie {
  medicalCenters!: Table<MedicalCenter, UUID>;
  patients!: Table<Patient, UUID>;
  procedureTypes!: Table<ProcedureType, UUID>;
  anesthesiaTechniques!: Table<AnesthesiaTechnique, UUID>;
  icuVisits!: Table<ICUVisit, UUID>;
  anesthesiaCases!: Table<AnesthesiaCase, UUID>;
  nonORProcedures!: Table<NonORProcedure, UUID>;
  aggregateActivities!: Table<AggregateActivity, UUID>;
  reminders!: Table<Reminder, UUID>;
  appSettings!: Table<AppSettings, 'app'>;
  auditLogs!: Table<AuditLog, UUID>;
  syncMetadata!: Table<SyncMetadata, string>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(SCHEMA_VERSION).stores({
      medicalCenters: 'id, ownerId, isDeleted, sortOrder',
      patients: 'id, ownerId, isDeleted',
      procedureTypes: 'id, ownerId, kind, parentId, builtInKey, isDeleted',
      anesthesiaTechniques: 'id, ownerId, key, isDeleted',
      icuVisits:
        'id, ownerId, medicalCenterId, patientId, [isDeleted+visitDate], [medicalCenterId+visitDate], [medicalCenterId+visitDate+patientId]',
      anesthesiaCases:
        'id, ownerId, medicalCenterId, specialtyId, patientId, *techniqueIds, [isDeleted+caseDate], [medicalCenterId+caseDate]',
      nonORProcedures:
        'id, ownerId, medicalCenterId, procedureTypeId, patientId, *techniqueIds, [isDeleted+caseDate], [procedureTypeId+caseDate], [medicalCenterId+caseDate]',
      aggregateActivities:
        'id, ownerId, medicalCenterId, scopeKey, [isDeleted+scopeDate], [module+medicalCenterId+scopeDate]',
      appSettings: 'id',
      auditLogs: 'id, ownerId, occurredAt, entityType, entityId',
      syncMetadata: 'id',
    });
    this.version(2).stores({
      medicalCenters: 'id, ownerId, isDeleted, sortOrder',
      patients: 'id, ownerId, isDeleted',
      procedureTypes: 'id, ownerId, kind, parentId, builtInKey, isDeleted',
      anesthesiaTechniques: 'id, ownerId, key, isDeleted',
      icuVisits:
        'id, ownerId, medicalCenterId, patientId, [isDeleted+visitDate], [medicalCenterId+visitDate], [medicalCenterId+visitDate+patientId], [visitDate+patientId]',
      anesthesiaCases:
        'id, ownerId, medicalCenterId, specialtyId, patientId, *techniqueIds, [isDeleted+caseDate], [medicalCenterId+caseDate]',
      nonORProcedures:
        'id, ownerId, medicalCenterId, procedureTypeId, patientId, *techniqueIds, [isDeleted+caseDate], [procedureTypeId+caseDate], [medicalCenterId+caseDate]',
      aggregateActivities:
        'id, ownerId, medicalCenterId, scopeKey, [isDeleted+scopeDate], [module+medicalCenterId+scopeDate]',
      appSettings: 'id',
      auditLogs: 'id, ownerId, occurredAt, entityType, entityId',
      syncMetadata: 'id',
    });
    this.version(3).stores({
      medicalCenters: 'id, ownerId, isDeleted, sortOrder',
      patients: 'id, ownerId, isDeleted',
      procedureTypes: 'id, ownerId, kind, parentId, builtInKey, isDeleted',
      anesthesiaTechniques: 'id, ownerId, key, isDeleted',
      icuVisits:
        'id, ownerId, medicalCenterId, patientId, [isDeleted+visitDate], [medicalCenterId+visitDate], [medicalCenterId+visitDate+patientId], [visitDate+patientId]',
      anesthesiaCases:
        'id, ownerId, medicalCenterId, specialtyId, patientId, *techniqueIds, [isDeleted+caseDate], [medicalCenterId+caseDate]',
      nonORProcedures:
        'id, ownerId, medicalCenterId, procedureTypeId, patientId, *techniqueIds, [isDeleted+caseDate], [procedureTypeId+caseDate], [medicalCenterId+caseDate]',
      aggregateActivities:
        'id, ownerId, medicalCenterId, scopeKey, [isDeleted+scopeDate], [module+medicalCenterId+scopeDate]',
      reminders: 'id, ownerId, patientId, completedAt, [isDeleted+dueDate], [completedAt+dueDate]',
      appSettings: 'id',
      auditLogs: 'id, ownerId, occurredAt, entityType, entityId',
      syncMetadata: 'id',
    });
  }
}
