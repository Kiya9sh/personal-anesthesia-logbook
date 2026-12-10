import type { MedicalCenter, ProcedureKind, UUID } from '../../domain/types';
import type { LogbookDb } from '../db/logbookDb';

/** A referenced record is missing or deleted. Thrown before anything is written. */
export class InvalidReferenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidReferenceError';
  }
}

// The helpers below read through the database, so each must run inside a transaction that includes the table it reads.

export async function requireLiveCenter(db: LogbookDb, id: UUID): Promise<MedicalCenter> {
  const center = await db.medicalCenters.get(id);
  if (!center || center.isDeleted === 1) throw new InvalidReferenceError('Medical center not found');
  return center;
}

export function requireIcuUnit(center: MedicalCenter, unitId: UUID): void {
  if (!center.icuUnits.some((unit) => unit.id === unitId && unit.isActive)) {
    throw new InvalidReferenceError('ICU unit not found at this medical center');
  }
}

export async function requireLivePatient(db: LogbookDb, id: UUID): Promise<void> {
  const patient = await db.patients.get(id);
  if (!patient || patient.isDeleted === 1) throw new InvalidReferenceError('Patient not found');
}

export async function requireLiveProcedure(db: LogbookDb, id: UUID, kind: ProcedureKind): Promise<void> {
  const procedure = await db.procedureTypes.get(id);
  if (!procedure || procedure.isDeleted === 1 || procedure.kind !== kind || !procedure.isActive) {
    throw new InvalidReferenceError(`Procedure not found (${kind})`);
  }
}

export async function requireActiveTechniques(db: LogbookDb, ids: UUID[]): Promise<void> {
  const techniques = await db.anesthesiaTechniques.bulkGet(ids);
  if (techniques.some((technique) => !technique || technique.isDeleted === 1 || !technique.isActive)) {
    throw new InvalidReferenceError('Anesthesia technique not found');
  }
}
