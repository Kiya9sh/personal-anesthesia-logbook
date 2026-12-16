import { z } from 'zod';
import { BACKUP_STORES, type BackupStoreName, type StoredRow } from './stores';

export const BACKUP_FORMAT = 'personal-anesthesia-logbook.backup';
export const BACKUP_FORMAT_VERSION = 1;
export const JSON_BACKUP_FORMAT = 'personal-anesthesia-logbook.json-backup';
export const JSON_BACKUP_FORMAT_VERSION = 1;
export const MIN_PASSPHRASE_LENGTH = 12;
/** Iterations for new backups. Files that ask for fewer are refused, so a damaged file cannot weaken the key. */
export const PBKDF2_ITERATIONS = 600_000;
/** Upper bound on a file's iteration count, so a hostile file cannot force an unbounded key derivation. */
const MAX_PBKDF2_ITERATIONS = 10_000_000;

export const NOT_A_BACKUP = 'This file is not a valid logbook backup';
export const WRONG_PASSPHRASE = 'Wrong passphrase, or the backup file is damaged';
export const PASSPHRASE_REQUIRED = 'Enter the passphrase for this encrypted backup';
export const NEWER_BACKUP = 'This backup was made by a newer version of the app. Update the app first';
export const INVALID_CONTENTS = 'The backup contents are invalid, so nothing was restored';

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

export const backupHeaderSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.literal(BACKUP_FORMAT_VERSION),
  appVersion: z.string().max(40),
  schemaVersion: z.number().int().min(1),
  createdAt: z.string().min(1),
  kdf: z.object({
    name: z.literal('PBKDF2'),
    hash: z.literal('SHA-256'),
    iterations: z.number().int().min(PBKDF2_ITERATIONS).max(MAX_PBKDF2_ITERATIONS),
    saltB64: z.string().min(1),
  }),
  cipher: z.object({
    name: z.literal('AES-GCM'),
    tagLength: z.literal(128),
    ivB64: z.string().min(1),
  }),
});

export const backupEnvelopeSchema = backupHeaderSchema.extend({ ciphertextB64: z.string().min(1) });

export type BackupHeader = z.infer<typeof backupHeaderSchema>;
export type BackupEnvelope = z.infer<typeof backupEnvelopeSchema>;

/** The header fields the ciphertext is bound to, in a fixed order. Changing any of them makes decryption fail. */
export function headerAad(header: BackupHeader): string {
  return JSON.stringify([
    header.format,
    header.formatVersion,
    header.appVersion,
    header.schemaVersion,
    header.createdAt,
    header.kdf.iterations,
    header.kdf.saltB64,
    header.cipher.ivB64,
  ]);
}

const storedRowSchema = z.object({ id: z.string().min(1) }).passthrough();
const storesShape = Object.fromEntries(BACKUP_STORES.map((name) => [name, z.array(storedRowSchema)])) as Record<
  BackupStoreName,
  z.ZodArray<typeof storedRowSchema>
>;

export const backupPayloadSchema = z.object({ stores: z.object(storesShape) });

export const jsonBackupHeaderSchema = z.object({
  format: z.literal(JSON_BACKUP_FORMAT),
  formatVersion: z.literal(JSON_BACKUP_FORMAT_VERSION),
  appVersion: z.string().max(40),
  schemaVersion: z.number().int().min(1),
  createdAt: z.string().min(1),
});

export const jsonBackupSchema = jsonBackupHeaderSchema.extend({ stores: z.object(storesShape) });

export type JsonBackupHeader = z.infer<typeof jsonBackupHeaderSchema>;
export type BackupStores = Record<BackupStoreName, StoredRow[]>;
