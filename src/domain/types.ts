export type UUID = string;
/** Gregorian clinical day, 'YYYY-MM-DD', no time zone. */
export type CivilDate = string;
/** ISO 8601 UTC timestamp. */
export type IsoTimestamp = string;

/** Shape version of every record. Bump it together with a migration when a record's shape changes. */
export const RECORD_SCHEMA_VERSION = 1;
/** Owner of all records in the single-user release. */
export const LOCAL_OWNER_ID = 'local';

export interface BaseRecord {
  id: UUID;
  ownerId: string;
  schemaVersion: number;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
  deletedAt: IsoTimestamp | null;
  /** Indexable mirror of deletedAt: IndexedDB cannot index null. */
  isDeleted: 0 | 1;
}

export type AsaClass = 1 | 2 | 3 | 4 | 5 | 6;
export type Urgency = 'elective' | 'emergency';
export type Module = 'ICU' | 'NON_OR';

export interface LocalizedName {
  en: string;
  fa?: string;
}

export interface ICUUnit {
  id: UUID;
  name: string;
  isActive: boolean;
}

export interface MedicalCenter extends BaseRecord {
  name: string;
  shortName?: string;
  isActive: boolean;
  sortOrder: number;
  icuUnits: ICUUnit[];
}

/** Optional. Names are direct identifiers; they stay on the device and are excluded from exports by default. */
export interface Patient extends BaseRecord {
  name?: string;
  pastMedicalHistory?: string;
  events?: string;
}

export type ProcedureKind = 'OR_SPECIALTY' | 'OR_PROCEDURE' | 'NON_OR';

export interface ProcedureType extends BaseRecord {
  kind: ProcedureKind;
  name: LocalizedName;
  builtInKey?: string;
  parentId?: UUID;
  isActive: boolean;
  sortOrder: number;
}

export type TechniqueCategory = 'general' | 'regional' | 'neuraxial' | 'monitored_sedation' | 'local' | 'other';

export interface AnesthesiaTechnique extends BaseRecord {
  key?: string;
  name: LocalizedName;
  category: TechniqueCategory;
  isActive: boolean;
}

/** The hospital name is a snapshot kept in sync on rename (architecture rule R9). */
export interface ICUVisit extends BaseRecord {
  medicalCenterId: UUID;
  medicalCenterName: string;
  unitId: UUID;
  visitDate: CivilDate;
  patientId?: UUID;
  clinicalNotes?: string;
}

export interface AnesthesiaCase extends BaseRecord {
  medicalCenterId: UUID;
  medicalCenterName: string;
  caseDate: CivilDate;
  patientId?: UUID;
  specialtyId: UUID;
  procedureTypeId?: UUID;
  procedureText?: string;
  techniqueIds: UUID[];
  asaClass: AsaClass;
  urgency: Urgency;
  durationMinutes?: number;
  notes?: string;
}

export interface NonORProcedure extends BaseRecord {
  medicalCenterId: UUID;
  medicalCenterName: string;
  procedureTypeId: UUID;
  caseDate: CivilDate;
  patientId?: UUID;
  techniqueIds?: UUID[];
  asaClass?: AsaClass;
  durationMinutes?: number;
  notes?: string;
}

/** Patients for one scope who were not entered individually (additive counting, rule R3). */
export interface AggregateActivity extends BaseRecord {
  module: Module;
  medicalCenterId: UUID;
  scopeDate: CivilDate;
  scopeRefId: UUID;
  scopeKey: string;
  count: number;
  notes?: string;
}

export interface AppSettings {
  id: 'app';
  schemaVersion: number;
  language: 'fa' | 'en';
  calendar: 'jalali' | 'gregorian';
  theme: 'light' | 'dark' | 'system';
  defaultMedicalCenterId?: UUID;
  backupReminderDays: number;
  auditRetentionDays: number;
  updatedAt: IsoTimestamp;
}

export type AuditAction = 'create' | 'update' | 'delete' | 'restore' | 'backup' | 'export' | 'settings' | 'wipe';

/** Records who changed what. Field names only, never values. */
export interface AuditLog {
  id: UUID;
  ownerId: string;
  schemaVersion: number;
  occurredAt: IsoTimestamp;
  action: AuditAction;
  entityType: string;
  entityId?: UUID;
  changedFields?: string[];
}

/** Local bookkeeping. Future sync state lives here too. */
export interface SyncMetadata {
  id: string;
  schemaVersion: number;
  deviceId?: UUID;
  lastBackupAt?: IsoTimestamp;
  lastExportAt?: IsoTimestamp;
  lastIntegrityCheckAt?: IsoTimestamp;
  cursor?: string;
}
