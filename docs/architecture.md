# Personal Anesthesia Practice Logbook: Step 1 Architecture and Database Schema

Status: architecture baseline. The application now implements the local Dexie repositories, clinical entry and reporting screens, encrypted backup, bilingual preferences, and PWA/Pages scaffolding. See README and the user guide for current runtime behavior.

---

## 1. Principles

1. Local first. All data stays in the browser's IndexedDB. There is no backend, no account, no analytics and no third-party request. The only data leaving the device is a file the user explicitly exports.
2. One source of truth for numbers. Every count shown on the dashboard, in reports and in exports comes from one statistics engine. Components never sum raw rows.
3. Data integrity before features. Invariants are enforced in the domain and repository layers, not only in forms.
4. Minimal patient data. The app stores no national IDs or hospital record numbers. Patient names are optional and kept only on the device, encrypted in backups and left out of exports by default.
5. Future multi-user support is prepared by fields (`ownerId`, `id` as UUID, `updatedAt`, soft deletes), not by a backend. Sync is designed later as a separate module.

---

## 2. Technology stack

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript, `strict` plus `noUncheckedIndexedAccess` | No `any` in `src/`. |
| Build | Vite | Output is static files for GitHub Pages. |
| UI | React, Tailwind CSS, shadcn/ui | shadcn components are copied into `src/components/ui`, so there is no runtime UI dependency. |
| Routing | React Router with `HashRouter` | GitHub Pages has no SPA fallback, so hash routes avoid 404s on reload and keep the service worker scope simple. |
| Storage | Dexie.js on IndexedDB, `dexie-react-hooks` for live queries | Dexie is the only module that touches IndexedDB. |
| Forms and validation | React Hook Form, Zod, `@hookform/resolvers` | The same Zod schemas validate forms, repository writes and imported backups. |
| Charts | Recharts | Calendar heatmap is hand-built with Tailwind grid, no extra dependency. |
| i18n | i18next, react-i18next | English and Persian, with key-parity tests. |
| Calendars | Own module `src/domain/calendar/jalali.ts`, formatting via `Intl` | No date library. Verified against `Intl` (`fa-IR-u-ca-persian`) in tests. |
| PWA | vite-plugin-pwa (Workbox), `registerType: 'prompt'` | Precaches the app shell and bundled fonts. |
| Crypto | Web Crypto API (PBKDF2 plus AES-GCM) | No crypto library. |
| Tests | Vitest, fake-indexeddb, Testing Library, Playwright | Unit, repository, migration, backup, and browser end-to-end tests. |
| Lint and types | ESLint (flat config, typescript-eslint, react-hooks, jsx-a11y), `tsc --noEmit` | |
| Package manager | npm with committed `package-lock.json` | Node LTS in CI. |
| CI and hosting | GitHub Actions, GitHub Pages | Two workflows: `ci.yml` and `deploy-pages.yml`. |

Runtime dependencies are limited to: react, react-dom, react-router-dom, dexie, dexie-react-hooks, recharts, react-hook-form, @hookform/resolvers, zod, i18next, react-i18next, clsx, tailwind-merge, class-variance-authority, lucide-react, and the Radix primitives pulled in by shadcn.

---

## 3. Architecture layers

```
UI            features/*/components, components/ui, components/shared   (React only, no Dexie imports)
  |
Hooks         features/*/hooks   (useLiveQuery wrappers, form hooks)
  |
Application   features/*/service.ts, services/backup, services/export, services/updates
  |                              (use cases: registerIcuVisit, buildDashboard, createBackup ...)
Domain        domain/*           (types, Zod schemas, pure rules, statistics engine, calendar)  NO I/O
  |
Data          data/db (Dexie instance, versions, upgrades), data/repositories (one per entity), data/audit
  |
Platform      platform/ (crypto, file download and upload, service worker, storage persistence)
```

Rules:
- Components do not import from `data/`. They use hooks, and hooks use services.
- `domain/` imports nothing from React, Dexie or the DOM, so it is unit-tested in plain Node.
- Every write goes through a repository method. Each repository write runs in a single Dexie transaction together with its audit log entry.

Target folder layout (created in Step 2):

```
public/                     icons, favicon, fonts (Vazirmatn woff2, self-hosted)
src/
  app/                      App.tsx, router, providers, theme and language bootstrap
  domain/
    types.ts                entity types and common base fields
    schemas/                Zod schemas, one file per entity
    calendar/               jalali.ts, civil-date helpers, month ranges
    statistics/             engine.ts (effective counts), selectors, comparisons
    reports/                report model (period, grouping, rows)
    rules/                  scope-key builder, duplicate detection, ASA labels
  data/
    db/                     logbookDb.ts (Dexie class), versions.ts, upgrades/
    repositories/           medicalCenters, patients, procedureTypes, techniques,
                            icuVisits, anesthesiaCases, nonORProcedures,
                            aggregateActivities, settings, audit, syncMetadata
    audit/                  audit writer used inside transactions
  services/
    backup/                 envelope.ts, crypto.ts, restore.ts, merge.ts
    export/                 csv.ts, markdown.ts
    updates/                serviceWorker.ts, versionInfo.ts
    security/               appLock.ts, autoLock.ts
  features/
    dashboard/  icu/  operatingRoom/  nonOR/  reports/  settings/
  components/
    ui/                     shadcn components
    shared/                 DateField (Jalali/Gregorian), CenterSelect, etc.
  locales/en/*.json  locales/fa/*.json
  platform/                 browser adapters (download, file picker, persist)
tests/
  unit/                     domain, calendar, schemas, statistics, rules
  repositories/             Dexie tests on fake-indexeddb
  migrations/               fixtures from each prior version, upgrade assertions
  backup/                   round trip, tamper, merge, restore atomicity
  e2e/                      Playwright: ICU, OR, Non-OR, dashboard, offline, update
docs/                       architecture, schema, backup format, user guide
.github/workflows/          ci.yml, deploy-pages.yml
```

---

## 4. Date and time conventions

- Civil dates (a clinical day) are stored as `CivilDate`, a Gregorian string `YYYY-MM-DD` with no time zone. A case on 2025-03-01 stays on 2025-03-01 wherever the phone is. Lexicographic order equals chronological order, so IndexedDB range queries work directly.
- System timestamps (`createdAt`, `updatedAt`, `deletedAt`, `occurredAt`) are ISO 8601 UTC strings produced by `new Date().toISOString()`.
- Jalali is a display and input concern only. Storage is always Gregorian. A Jalali month filter is converted to a Gregorian `[start, end]` range before querying.
- The Jalali module provides `toJalali`, `fromJalali`, `jalaliMonthLength`, `jalaliMonthRange` and `isLeapJalali`.
- Verification: tests compare results against `Intl.DateTimeFormat` with `fa-IR-u-ca-persian` over 1300 to 1500 AH, check month boundaries and leap years, and check known Nowruz dates. Any disagreement is a failing test to resolve before release.
- Digits: the UI can show Persian or Latin digits, chosen by locale. Exports (CSV, Markdown) always use Latin digits, so they stay machine-readable.

---

## 5. Domain model

### 5.1 Common fields (every stored record)

```ts
export type UUID = string;               // crypto.randomUUID()
export type CivilDate = string;          // 'YYYY-MM-DD' Gregorian, no time zone
export type IsoTimestamp = string;       // 'YYYY-MM-DDTHH:mm:ss.sssZ'

export interface BaseRecord {
  id: UUID;                 // primary key, never reused
  ownerId: string;          // 'local' in v1; a user id once multi-user exists
  schemaVersion: number;    // shape version of this record, starts at 1
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
  deletedAt: IsoTimestamp | null; // soft delete (tombstone)
  isDeleted: 0 | 1;         // indexable mirror of deletedAt (IndexedDB cannot index null)
}
```

Soft delete is the default. Rows with `isDeleted = 1` are excluded by every repository read and by every statistic. Permanent removal happens only through "Delete all local data" or a restore in replace mode.

### 5.2 Shared value types

```ts
export type AsaClass = 1 | 2 | 3 | 4 | 5 | 6;   // ASA physical status; "E" is shown from urgency
export type Urgency = 'elective' | 'emergency';
export type Module = 'ICU' | 'NON_OR';          // modules that accept aggregate counts

export interface LocalizedName { en: string; fa?: string; }
```

### 5.3 Entities

```ts
// MedicalCenters
export interface ICUUnit { id: UUID; name: string; isActive: boolean; }
export interface MedicalCenter extends BaseRecord {
  name: string;             // max 80
  shortName?: string;       // max 16, used in charts
  isActive: boolean;        // inactive centers stay visible in old records
  sortOrder: number;
  icuUnits: ICUUnit[];      // small catalog, always read with its center
}

// Patients: optional; every field is optional
export interface Patient extends BaseRecord {
  name?: string;               // max 120
  pastMedicalHistory?: string; // max 2000
  events?: string;             // max 2000
}

// ProcedureTypes: surgical specialties, OR procedures and non-OR procedures
export type ProcedureKind = 'OR_SPECIALTY' | 'OR_PROCEDURE' | 'NON_OR';
export interface ProcedureType extends BaseRecord {
  kind: ProcedureKind;
  name: LocalizedName;      // user-editable; built-ins carry a key
  builtInKey?: string;      // for example 'NON_OR_COLONOSCOPY'; null for user-defined
  parentId?: UUID;          // OR_PROCEDURE -> OR_SPECIALTY
  isActive: boolean;
  sortOrder: number;
}

// AnesthesiaTechniques
export type TechniqueCategory = 'general' | 'regional' | 'neuraxial' | 'monitored_sedation' | 'local' | 'other';
export interface AnesthesiaTechnique extends BaseRecord {
  key?: string;             // built-in key, for example 'GA_ETT'; null for user-defined
  name: LocalizedName;
  category: TechniqueCategory;
  isActive: boolean;
}

// ICUVisits: one individual ICU patient visit
export interface ICUVisit extends BaseRecord {
  medicalCenterId: UUID;
  medicalCenterName: string; // snapshot of the hospital name, kept in sync on rename (R9)
  unitId: UUID;             // ICUUnit.id inside the center
  visitDate: CivilDate;
  patientId?: UUID;
  clinicalNotes?: string;   // max 2000
}

// AnesthesiaCases: one individual operating-room case
export interface AnesthesiaCase extends BaseRecord {
  medicalCenterId: UUID;
  medicalCenterName: string; // snapshot of the hospital name, kept in sync on rename (R9)
  caseDate: CivilDate;
  patientId?: UUID;
  specialtyId: UUID;        // ProcedureType kind OR_SPECIALTY
  procedureTypeId?: UUID;   // ProcedureType kind OR_PROCEDURE
  procedureText?: string;   // free text, max 200; required if procedureTypeId is empty
  techniqueIds: UUID[];     // at least one; multi-valued (for example GA plus block)
  asaClass: AsaClass;
  urgency: Urgency;
  durationMinutes?: number; // integer 1 to 1440
  notes?: string;           // max 2000
}

// NonORProcedures: one individual non-OR anesthesia procedure
export interface NonORProcedure extends BaseRecord {
  medicalCenterId: UUID;
  medicalCenterName: string; // snapshot of the hospital name, kept in sync on rename (R9)
  procedureTypeId: UUID;    // ProcedureType kind NON_OR
  caseDate: CivilDate;
  patientId?: UUID;
  techniqueIds?: UUID[];
  asaClass?: AsaClass;
  durationMinutes?: number;
  notes?: string;
}

// AggregateActivities: a declared total for one scope (see section 6)
export interface AggregateActivity extends BaseRecord {
  module: Module;
  medicalCenterId: UUID;
  scopeDate: CivilDate;
  scopeRefId: UUID;         // ICU unitId, or NON_OR ProcedureType id
  scopeKey: string;         // derived: `${module}|${medicalCenterId}|${scopeDate}|${scopeRefId}`
  count: number;            // patients for this scope not entered individually (additive, R3)
  notes?: string;
}

// AppSettings: single row, id = 'app'
export interface AppSettings {
  id: 'app';
  schemaVersion: number;
  language: 'fa' | 'en';
  calendar: 'jalali' | 'gregorian';
  theme: 'light' | 'dark' | 'system';
  defaultMedicalCenterId?: UUID;
  appLock?: { enabled: boolean; saltB64: string; iterations: number; hashB64: string };
  autoLockMinutes: number;  // 0 means never
  backupReminderDays: number;
  auditRetentionDays: number;
  updatedAt: IsoTimestamp;
}

// AuditLogs: who did what, never the values
export interface AuditLog {
  id: UUID;
  ownerId: string;
  schemaVersion: number;
  occurredAt: IsoTimestamp;
  action: 'create' | 'update' | 'delete' | 'restore' | 'backup' | 'export' | 'settings' | 'wipe';
  entityType: string;       // for example 'icuVisits'
  entityId?: UUID;
  changedFields?: string[]; // names only, never values
}

// SyncMetadata: local bookkeeping; future sync state lives here too
export interface SyncMetadata {
  id: 'device' | string;    // 'device', or an entity name when sync exists
  schemaVersion: number;
  deviceId?: UUID;          // created once, used by future sync
  lastBackupAt?: IsoTimestamp;
  lastExportAt?: IsoTimestamp;
  lastIntegrityCheckAt?: IsoTimestamp;
  cursor?: string;          // reserved for future sync; unused in v1
}
```

### 5.4 Validation limits (Zod, shared by forms, repositories and backup import)

| Field | Rule |
|---|---|
| Dates | `CivilDate` between 2000-01-01 and today. Future dates are rejected. |
| `count` (aggregate) | Integer 0 to 5000. |
| `durationMinutes` | Integer 1 to 1440. |
| `asaClass` | Integer 1 to 6. |
| Patient fields (`name`, `pastMedicalHistory`, `events`) | Optional. Length caps above. Stored trimmed. |
| Text fields | Length caps listed above. Stored trimmed. |
| `techniqueIds` | At least one entry for OR cases. Every id must exist and be active. |
| Foreign keys | Each referenced id must exist and not be deleted, checked in the repository. |

---

## 6. Counting rules: preventing double counting

These rules are the core of the statistics engine.

R1. Each individual record (ICU visit, OR case, non-OR procedure) counts as exactly 1 in its module. Deleted records count as 0.

R2. An aggregate record is a count of patients for one scope (a center, a day, and an ICU unit or a non-OR procedure type) who were not entered individually. For example, "ICU Unit A, 2025-03-01: 9 more patients". Aggregates are entered per day, so a week, month or custom period is the sum of its days.

R3. Effective count for a scope = number of individual records in that scope + aggregate count for that scope. The two are disjoint by definition, so the engine adds them. The aggregate form shows the individual count for the same scope beside its input, and asks only for patients not already recorded individually. This relies on the user's entry discipline; the form is the only guard against double entry.

R4. Only one live aggregate may exist per `scopeKey`. The repository rejects a second one and the UI opens the existing record instead.

R5. An ICU visit is unique per patient per day: within one medical center and one `visitDate`, a given `patientId` can have only one live visit. The repository rejects a second one. Visits without a `patientId` are not checked.

R6. Every statistic, report and export comes from one function, `computeActivity(snapshot, filter)`, in `domain/statistics`. Dashboard, reports and CSV use the same numbers.

R7. "Distinct patients" is computed only from `patientId` and is labelled that way. It is never mixed with aggregate counts.

R8. For OR cases and non-OR procedures, a possible duplicate (same center, date, procedure and `patientId`) produces a warning, not a block. The user decides. ICU visits are blocked by R5 instead.

R9. Every individual procedure record (ICU visit, OR case, non-OR procedure) carries the hospital name as well as `medicalCenterId`. The name is a snapshot, so lists, reports and exports show it directly. Renaming a medical center updates `medicalCenterName` on all its live individual records in the same transaction, so the snapshot never goes stale. Aggregate records do not store the name; their list views resolve it from `medicalCenterId`.

Example: ICU Unit A on 2025-03-01 has 3 individual visits and an aggregate of 9 patients not entered individually.
Effective = 3 + 9 = 12. A period total is the sum of the effective daily totals in that period.

---

## 7. Database: Dexie schema, version 1

```ts
// data/db/logbookDb.ts
import Dexie, { type Table } from 'dexie';

export class LogbookDb extends Dexie {
  medicalCenters!: Table<MedicalCenter, UUID>;
  patients!: Table<Patient, UUID>;
  procedureTypes!: Table<ProcedureType, UUID>;
  anesthesiaTechniques!: Table<AnesthesiaTechnique, UUID>;
  icuVisits!: Table<ICUVisit, UUID>;
  anesthesiaCases!: Table<AnesthesiaCase, UUID>;
  nonORProcedures!: Table<NonORProcedure, UUID>;
  aggregateActivities!: Table<AggregateActivity, UUID>;
  appSettings!: Table<AppSettings, 'app'>;
  auditLogs!: Table<AuditLog, UUID>;
  syncMetadata!: Table<SyncMetadata, string>;

  constructor() {
    super('personal-anesthesia-logbook');
    this.version(1).stores({
      medicalCenters:       'id, ownerId, isDeleted, sortOrder',
      patients:             'id, ownerId, isDeleted',
      procedureTypes:       'id, ownerId, kind, parentId, isDeleted',
      anesthesiaTechniques: 'id, ownerId, key, isDeleted',
      icuVisits:            'id, ownerId, medicalCenterId, patientId, [isDeleted+visitDate], [medicalCenterId+visitDate], [medicalCenterId+visitDate+patientId]',
      anesthesiaCases:      'id, ownerId, medicalCenterId, specialtyId, patientId, *techniqueIds, [isDeleted+caseDate], [medicalCenterId+caseDate]',
      nonORProcedures:      'id, ownerId, medicalCenterId, procedureTypeId, patientId, *techniqueIds, [isDeleted+caseDate], [procedureTypeId+caseDate], [medicalCenterId+caseDate]',
      aggregateActivities:  'id, ownerId, medicalCenterId, scopeKey, [isDeleted+scopeDate], [module+medicalCenterId+scopeDate]',
      appSettings:          'id',
      auditLogs:            'id, ownerId, occurredAt, entityType, entityId',
      syncMetadata:         'id',
    });
  }
}
```

Index notes:
- `[medicalCenterId+visitDate+patientId]` serves the one-visit-per-patient-per-day check (R5). The repository looks up live rows with this key before inserting.
- `[isDeleted+x]` compound indexes serve date-range queries for live rows: `where('[isDeleted+visitDate]').between([0, from], [0, to], true, true)`.
- `*techniqueIds` (multi-entry) serves technique distribution reports.
- `scopeKey` serves the uniqueness check in R4.
- Seed data (built-in techniques, non-OR procedure types, a starter list of surgical specialties) is written on every open by `ensureBuiltIns` (`src/data/db/seed.ts`), idempotent by `builtInKey` and `key`. This replaces Dexie's `populate` hook, which runs only when a database is created and would miss built-ins added in later versions. Medical centers are not seeded.

---

## 8. Migrations and data preservation

- Dexie schema changes are added as new `this.version(n)` blocks. Old blocks are never edited. Data changes use `.upgrade(tx => ...)`.
- Record shape changes use `schemaVersion` on each record. Upgrade functions in `data/db/upgrades/` convert records to the current shape, and each one has a test.
- Migration tests: for every released version, a fixture database is created with fake-indexeddb, upgraded to the current version, and checked. Fixtures are committed under `tests/migrations/fixtures/`, containing no personal data.
- Upgrades are additive by default. A destructive change needs a separate decision and a note in `docs/`.
- Opening the database never deletes it. If the stored database version is newer than the app supports (for example after a rollback to an older cached build), Dexie raises `VersionError`. The app then shows an "update required" screen and writes nothing.
- The app calls `navigator.storage.persist()` at first run to reduce the risk of the browser evicting the data.
- Before a version upgrade runs, the app writes a recovery snapshot (encrypted, see section 9) to the user's download folder only when the user chooses. Automatic snapshots are not stored in the same database, because a failed upgrade would take them with it.

---

## 9. Backup, restore and encryption

File format: `.plbackup` (JSON envelope).

```ts
interface BackupEnvelope {
  format: 'personal-anesthesia-logbook.backup';
  formatVersion: 1;
  appVersion: string;        // package version at export
  schemaVersion: number;     // database schema version at export
  createdAt: IsoTimestamp;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: 600000; saltB64: string };
  cipher: { name: 'AES-GCM'; ivB64: string; tagLength: 128 };
  ciphertextB64: string;     // encrypted JSON payload
}
```

- Encryption is on by default and cannot be turned off. Passphrase minimum 12 characters, with a strength hint.
- Key: PBKDF2-HMAC-SHA256, 600,000 iterations, random 16-byte salt per file. Cipher: AES-256-GCM with a random 12-byte IV per file.
- The envelope header (format, version, kdf and cipher parameters) is bound as additional authenticated data, so changing it fails decryption.
- The payload holds all stores as arrays of records, plus a checksum (SHA-256 of canonical JSON) for an extra integrity check.
- Plain JSON export is not offered in v1. Readable exports are the CSV and Markdown reports, which contain aggregates and no patient identifiers unless the user selects that option.
- The app warns that a forgotten passphrase cannot be recovered.

Restore flow:
1. The user picks a file. The envelope is parsed and checked (format, formatVersion supported, schemaVersion not newer than the app).
2. The user enters the passphrase. Decryption failure shows one generic message, covering wrong passphrase and tampering.
3. The payload is validated record by record with the Zod schemas. Any invalid record cancels the whole restore; nothing is written.
4. A preview shows counts per store and the number of conflicts.
5. The user chooses:
   - Replace: all live data is replaced in one transaction.
   - Merge: records are matched by `id`. The record with the newer `updatedAt` wins. Tombstones are honored when their `deletedAt` is newer.
6. Before writing, the app offers an encrypted safety backup of the current data.
7. The write runs in one Dexie transaction. On any error, the transaction rolls back and the data is unchanged.
8. A `restore` entry is written to the audit log, and `SyncMetadata.lastBackupAt` is updated.

Required tests: round trip for every store; wrong passphrase; one flipped byte in ciphertext, IV, salt or header; unsupported formatVersion; newer schemaVersion; invalid record causing full rollback; merge conflicts in both directions; tombstones; empty backup; large backup (10,000 records) within a time budget.

Delete all local data: requires an export first (or an explicit "skip" with a warning), then typing a confirmation word. It deletes the database and clears the app's caches.

---

## 10. Statistics and reports

Dashboard metrics (all from the engine):
- Totals: ICU visits (effective), OR cases, non-OR procedures.
- Monthly and yearly series, Gregorian and Jalali.
- Comparison by medical center (bar chart and table).
- Top surgical specialties and non-OR procedure types.
- Technique distribution (donut, multi-valued, so percentages are of technique mentions and the chart says so).
- ASA distribution and emergency share.
- Calendar heatmap: a Jalali or Gregorian month grid, colored by effective daily total.
- Recent activity: the last 20 records across modules, with edit links.

Reports:
- Periods: a day, a Jalali month, a Gregorian month, a Jalali year, a Gregorian year, or a custom range. Each period is converted to a Gregorian range first.
- Hospital-based report, procedure-based report, technique distribution, and period-to-period comparison.
- Export: Markdown (human-readable report) and CSV (UTF-8 with BOM for spreadsheets, Latin digits, one table per report). Every exported procedure row includes the hospital name. Exports carry no patient identifiers by default.

---

## 11. Security, privacy and PWA

Security and privacy:
- No external requests at runtime. A Content-Security-Policy meta tag in `index.html`: `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`. (`frame-ancestors` is ignored in meta tags and is noted as such.)
- No patient-identifying data in URLs, the console, the service worker cache or the audit log.
- Security settings: optional app lock (PIN or passphrase, PBKDF2-hashed, off by default), auto-lock after inactivity, and a clear statement that the lock is a screen gate, not encryption at rest.
- Dependencies are checked in CI with `npm audit --omit=dev`. Lockfile is committed.
- `.gitignore` excludes `*.plbackup`, `*.csv` exports, `.env*`, `coverage/`, `dist/`, `playwright-report/`, and any file under `tests/**/real-data/`.

PWA:
- Manifest: name, short name, `lang`, `dir`, standalone display, theme colors for light and dark, icons 192, 512 and maskable 512.
- Service worker (vite-plugin-pwa, `registerType: 'prompt'`): precaches the shell, fonts and icons. It never caches data, and it never skips waiting on its own.
- Update flow: a new worker waits, and an "Update available" notice appears. "Update now" first checks for unsaved forms, then activates the worker and reloads. The Settings "Check for updates" button calls `registration.update()` and reports the result.
- Version display: `package.json` version plus the short commit SHA, injected at build time.
- Offline: after the first load, the app runs with the network off. The data layer never needs the network.
- Installability: tested in Playwright by checking the manifest and service worker registration.

---

## 12. Testing, CI and deployment

Tests:
- Unit (Vitest): calendar conversions, statistics engine (R1 to R5 cases), scope-key builder, Zod schemas and limits, ASA labels.
- Repository (Vitest, fake-indexeddb): every write creates an audit entry in the same transaction, soft delete hides records, R4 uniqueness, foreign key checks.
- Migration: fixture upgrades (starts with version 1 fixture).
- Backup: section 9 test list.
- i18n: `en` and `fa` have identical key sets; no empty values.
- End-to-end (Playwright, Chromium): enter an ICU visit, an OR case and a non-OR procedure; check dashboard totals; export a report; back up and restore; go offline and reload; install check; update flow with a second build.

CI (`.github/workflows/ci.yml`, on pull requests and pushes): `npm ci`, `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, `npx playwright install --with-deps chromium`, `npm run test:e2e`, `npm audit --omit=dev`. Workflow permissions are read-only.

Deployment (`.github/workflows/deploy-pages.yml`, on pushes to `main`): build with `VITE_BASE=/<repository-name>/`, upload the Pages artifact, deploy with `actions/deploy-pages`. Permissions are limited to `pages: write` and `id-token: write`.

---

## 13. Decisions for validation

Each has the default I would apply if you do not change it.

1. Aggregate meaning. Decided: additive, effective = individual + aggregate (section 6).
2. Definition of an ICU visit. Decided: one record per patient per day, enforced per medical center (R5).
3. Patient data. Decided: optional name, past medical history and events. Names are direct identifiers and conflict with the minimisation principle, so they stay on the device, are encrypted in backups and are left out of CSV and Markdown exports by default.
4. App lock. Decided: none in v1.
5. Starting catalog. Default: built-in techniques and non-OR procedure types (endoscopy, colonoscopy, ERCP, bronchoscopy, MRI sedation, CT-related procedures, interventional radiology, other), a starter list of surgical specialties, and no medical centers (you add them).
6. Default language. Default: Persian, with English available.
7. License. Default: MIT for the code. The personal data is never part of the repository.
8. GitHub account and repository name. Decided: owner `kiya9sh`, repository `personal-anesthesia-logbook`, Pages URL `https://kiya9sh.github.io/personal-anesthesia-logbook/`.
9. Future multi-user. Default: `ownerId = 'local'` in v1, with no login or sync code. Confirm that this is enough for now.

---

## 14. Step 1 deliverables and next step

Implemented in this step: architecture, stack, layering, date conventions, domain types, counting rules, Dexie schema version 1, migration policy, backup format, security model, PWA update model, test and CI plan.

Implementation note: the original architecture was approved before code was written. The running implementation has evolved to schema version 2 to add the patient-per-clinical-day ICU lookup index; the migration preserves existing records. Features still requiring release verification are the full CI and Playwright run and the first GitHub Pages deployment.
