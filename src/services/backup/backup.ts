import { writeAudit } from '../../data/audit/auditWriter';
import { SCHEMA_VERSION, type LogbookDb } from '../../data/db/logbookDb';
import { nowIso } from '../../data/records';
import type { SyncMetadata } from '../../domain/types';
import { aesGcmDecrypt, aesGcmEncrypt, deriveAesKey, fromBase64, randomBytes, toBase64 } from './crypto';
import {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  BackupError,
  INVALID_CONTENTS,
  MIN_PASSPHRASE_LENGTH,
  NEWER_BACKUP,
  NOT_A_BACKUP,
  PASSPHRASE_REQUIRED,
  PBKDF2_ITERATIONS,
  WRONG_PASSPHRASE,
  JSON_BACKUP_FORMAT,
  JSON_BACKUP_FORMAT_VERSION,
  backupEnvelopeSchema,
  backupPayloadSchema,
  jsonBackupHeaderSchema,
  jsonBackupSchema,
  headerAad,
  type BackupEnvelope,
  type BackupHeader,
  type BackupStores,
  type JsonBackupHeader,
} from './envelope';
import { BACKUP_STORES, tableOf, type BackupStoreName, type StoredRow } from './stores';

const SALT_BYTES = 16;
const IV_BYTES = 12;
const DEVICE_ID = 'device';

export type RestoreMode = 'replace' | 'merge';
export type RestoreCounts = Partial<Record<BackupStoreName, number>>;

export interface OpenedBackup {
  header: BackupHeader | JsonBackupHeader;
  stores: BackupStores;
}

function assertPassphrase(passphrase: string): void {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new BackupError(`The passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters`);
  }
}

/** Reads every store in one read transaction, so the backup is a single consistent snapshot. */
async function readAllStores(db: LogbookDb): Promise<BackupStores> {
  const stores: Partial<Record<BackupStoreName, StoredRow[]>> = {};
  await db.transaction('r', db.tables, async () => {
    for (const name of BACKUP_STORES) stores[name] = await tableOf(db, name).toArray();
  });
  return stores as BackupStores;
}

/** Encrypts the stores into backup file text. Separate from createBackup so tests can seal invalid contents. */
export async function sealBackup(stores: BackupStores, passphrase: string, appVersion: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const header: BackupHeader = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion,
    schemaVersion: SCHEMA_VERSION,
    createdAt: nowIso(),
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: PBKDF2_ITERATIONS, saltB64: toBase64(salt) },
    cipher: { name: 'AES-GCM', tagLength: 128, ivB64: toBase64(iv) },
  };
  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS);
  const ciphertext = await aesGcmEncrypt(key, iv, headerAad(header), JSON.stringify({ stores }));
  const envelope: BackupEnvelope = { ...header, ciphertextB64: toBase64(ciphertext) };
  return JSON.stringify(envelope, null, 2);
}

/** Produces the encrypted backup text for the whole database and records that a backup was taken. */
export async function createBackup(db: LogbookDb, passphrase: string, appVersion: string): Promise<string> {
  assertPassphrase(passphrase);
  const stores = await readAllStores(db);
  const text = await sealBackup(stores, passphrase, appVersion);
  await recordBackupTaken(db);
  return text;
}

/** Produces a portable, unencrypted JSON backup for file-provider compatibility. */
export async function createJsonBackup(db: LogbookDb, appVersion: string): Promise<string> {
  const stores = await readAllStores(db);
  const text = JSON.stringify({
    format: JSON_BACKUP_FORMAT,
    formatVersion: JSON_BACKUP_FORMAT_VERSION,
    appVersion,
    schemaVersion: SCHEMA_VERSION,
    createdAt: nowIso(),
    stores,
  }, null, 2);
  await recordBackupTaken(db);
  return text;
}

async function recordBackupTaken(db: LogbookDb): Promise<void> {
  await db.transaction('rw', [db.syncMetadata, db.auditLogs], async () => {
    const current = await db.syncMetadata.get(DEVICE_ID);
    const device: SyncMetadata = current ?? { id: DEVICE_ID, schemaVersion: SCHEMA_VERSION };
    await db.syncMetadata.put({ ...device, lastBackupAt: nowIso() });
    await writeAudit(db, { action: 'backup', entityType: 'backup' });
  });
}

function parseJsonFile(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new BackupError(NOT_A_BACKUP);
  }
}

function parseEnvelope(json: unknown): BackupEnvelope {
  const parsed = backupEnvelopeSchema.safeParse(json);
  if (!parsed.success) throw new BackupError(NOT_A_BACKUP);
  return parsed.data;
}

async function decryptEnvelope(envelope: BackupEnvelope, passphrase: string): Promise<string> {
  try {
    const key = await deriveAesKey(passphrase, fromBase64(envelope.kdf.saltB64), envelope.kdf.iterations);
    return await aesGcmDecrypt(
      key,
      fromBase64(envelope.cipher.ivB64),
      headerAad(envelope),
      fromBase64(envelope.ciphertextB64),
    );
  } catch {
    throw new BackupError(WRONG_PASSPHRASE);
  }
}

function parseStores(plaintext: string): BackupStores {
  let json: unknown;
  try {
    json = JSON.parse(plaintext);
  } catch {
    throw new BackupError(INVALID_CONTENTS);
  }
  const parsed = backupPayloadSchema.safeParse(json);
  if (!parsed.success) throw new BackupError(INVALID_CONTENTS);
  return parsed.data.stores;
}

/** Reads and validates a portable JSON backup or a legacy encrypted backup. Nothing is written. */
export async function readBackup(text: string, passphrase?: string): Promise<OpenedBackup> {
  const json = parseJsonFile(text);
  const plainHeader = jsonBackupHeaderSchema.safeParse(json);
  if (plainHeader.success) {
    if (plainHeader.data.schemaVersion > SCHEMA_VERSION) throw new BackupError(NEWER_BACKUP);
    const plainBackup = jsonBackupSchema.safeParse(json);
    if (!plainBackup.success) throw new BackupError(INVALID_CONTENTS);
    return { header: plainHeader.data, stores: plainBackup.data.stores };
  }
  if (typeof json === 'object' && json !== null && 'format' in json && json.format === JSON_BACKUP_FORMAT) {
    throw new BackupError(INVALID_CONTENTS);
  }

  const envelope = parseEnvelope(json);
  if (envelope.schemaVersion > SCHEMA_VERSION) throw new BackupError(NEWER_BACKUP);
  if (!passphrase) throw new BackupError(PASSPHRASE_REQUIRED);
  const plaintext = await decryptEnvelope(envelope, passphrase);
  return { header: envelope, stores: parseStores(plaintext) };
}

function timestampOf(row: StoredRow): string | undefined {
  return typeof row.updatedAt === 'string' ? row.updatedAt : undefined;
}

/** Merge keeps the record with the newer updatedAt. A record that is not in the database is always taken. */
function shouldTakeIncoming(incoming: StoredRow, current: StoredRow | undefined): boolean {
  if (current === undefined) return true;
  const incomingAt = timestampOf(incoming);
  const currentAt = timestampOf(current);
  return incomingAt !== undefined && currentAt !== undefined && incomingAt > currentAt;
}

/**
 * Writes the stores in one transaction, so a failure rolls everything back. Replace clears every store
 * except the audit log, which is only ever added to. Merge keeps the newer copy of each record.
 */
export async function restoreBackup(db: LogbookDb, stores: BackupStores, mode: RestoreMode): Promise<RestoreCounts> {
  const written: RestoreCounts = {};
  await db.transaction('rw', db.tables, async () => {
    for (const name of BACKUP_STORES) {
      const table = tableOf(db, name);
      const incoming = stores[name];
      if (mode === 'replace' && name !== 'auditLogs') {
        await table.clear();
        await table.bulkPut(incoming);
        written[name] = incoming.length;
      } else {
        const existing = await table.bulkGet(incoming.map((row) => row.id));
        const toWrite = incoming.filter((row, index) => shouldTakeIncoming(row, existing[index]));
        await table.bulkPut(toWrite);
        written[name] = toWrite.length;
      }
    }
    await writeAudit(db, { action: 'restore', entityType: 'backup' });
  });
  return written;
}
