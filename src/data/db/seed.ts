import type { AnesthesiaTechnique, ProcedureType } from '../../domain/types';
import { newBaseFields, type NewRecord } from '../records';
import type { LogbookDb } from './logbookDb';

type BuiltInProcedureType = NewRecord<ProcedureType> & { builtInKey: string };
type BuiltInTechnique = NewRecord<AnesthesiaTechnique> & { key: string };

const specialty = (sortOrder: number, key: string, en: string, fa: string): BuiltInProcedureType => ({
  builtInKey: key,
  kind: 'OR_SPECIALTY',
  name: { en, fa },
  isActive: true,
  sortOrder,
});

const nonOr = (sortOrder: number, key: string, en: string, fa: string): BuiltInProcedureType => ({
  builtInKey: key,
  kind: 'NON_OR',
  name: { en, fa },
  isActive: true,
  sortOrder,
});

export const BUILT_IN_OR_SPECIALTIES: BuiltInProcedureType[] = [
  specialty(1, 'OR_SPECIALTY_GENERAL', 'General surgery', 'جراحی عمومی'),
  specialty(2, 'OR_SPECIALTY_CARDIAC', 'Cardiac surgery', 'جراحی قلب'),
  specialty(3, 'OR_SPECIALTY_THORACIC', 'Thoracic surgery', 'جراحی توراکس'),
  specialty(4, 'OR_SPECIALTY_NEURO', 'Neurosurgery', 'جراحی مغز و اعصاب'),
  specialty(5, 'OR_SPECIALTY_ORTHO', 'Orthopedics', 'ارتوپدی'),
  specialty(6, 'OR_SPECIALTY_OBSTETRIC', 'Obstetrics (cesarean section)', 'زایمان و سزارین'),
  specialty(7, 'OR_SPECIALTY_GYNECOLOGY', 'Gynecology', 'زنان'),
  specialty(8, 'OR_SPECIALTY_UROLOGY', 'Urology', 'ارولوژی'),
  specialty(9, 'OR_SPECIALTY_ENT', 'ENT', 'گوش، حلق و بینی'),
  specialty(10, 'OR_SPECIALTY_VASCULAR', 'Vascular surgery', 'جراحی عروق'),
  specialty(11, 'OR_SPECIALTY_PLASTIC', 'Plastic surgery', 'جراحی پلاستیک'),
  specialty(12, 'OR_SPECIALTY_OPHTHALMOLOGY', 'Ophthalmology', 'چشم'),
  specialty(13, 'OR_SPECIALTY_PEDIATRIC', 'Pediatric surgery', 'جراحی کودکان'),
  specialty(14, 'OR_SPECIALTY_TRAUMA', 'Trauma surgery', 'جراحی تروما'),
];

export const BUILT_IN_NON_OR_PROCEDURES: BuiltInProcedureType[] = [
  nonOr(1, 'NON_OR_ENDOSCOPY', 'Endoscopy', 'اندوسکوپی'),
  nonOr(2, 'NON_OR_COLONOSCOPY', 'Colonoscopy', 'کولونوسکوپی'),
  nonOr(3, 'NON_OR_ERCP', 'ERCP', 'ERCP'),
  nonOr(4, 'NON_OR_BRONCHOSCOPY', 'Bronchoscopy', 'برونکوسکوپی'),
  nonOr(5, 'NON_OR_MRI_SEDATION', 'MRI sedation', 'آرام‌بخشی MRI'),
  nonOr(6, 'NON_OR_CT', 'CT-related procedures', 'پروسیجرهای مرتبط با CT'),
  nonOr(7, 'NON_OR_INTERVENTIONAL_RADIOLOGY', 'Interventional radiology', 'رادیولوژی مداخله‌ای'),
  nonOr(8, 'NON_OR_OTHER', 'Other', 'سایر'),
];

export const BUILT_IN_TECHNIQUES: BuiltInTechnique[] = [
  { key: 'GA_ETT', name: { en: 'General, endotracheal tube', fa: 'عمومی با لوله تراشه' }, category: 'general', isActive: true },
  { key: 'GA_LMA', name: { en: 'General, supraglottic airway', fa: 'عمومی با ماسک حنجره‌ای' }, category: 'general', isActive: true },
  { key: 'SPINAL', name: { en: 'Spinal', fa: 'نخاعی' }, category: 'neuraxial', isActive: true },
  { key: 'EPIDURAL', name: { en: 'Epidural', fa: 'اپیدورال' }, category: 'neuraxial', isActive: true },
  { key: 'CSE', name: { en: 'Combined spinal-epidural', fa: 'نخاعی-اپیدورال ترکیبی' }, category: 'neuraxial', isActive: true },
  { key: 'PERIPHERAL_BLOCK', name: { en: 'Peripheral nerve block', fa: 'بلوک عصب محیطی' }, category: 'regional', isActive: true },
  { key: 'MAC', name: { en: 'Monitored anesthesia care', fa: 'آرام‌بخشی تحت پایش' }, category: 'monitored_sedation', isActive: true },
  { key: 'LOCAL', name: { en: 'Local infiltration', fa: 'بی‌حسی موضعی' }, category: 'local', isActive: true },
  { key: 'OTHER', name: { en: 'Other', fa: 'سایر' }, category: 'other', isActive: true },
];

/**
 * Adds any built-in entry that is not in the database yet. Idempotent: existing rows are
 * found by their key, including soft-deleted ones, so a built-in the user deleted is not revived.
 */
export async function ensureBuiltIns(db: LogbookDb): Promise<void> {
  await db.transaction('rw', [db.procedureTypes, db.anesthesiaTechniques], async () => {
    for (const item of [...BUILT_IN_OR_SPECIALTIES, ...BUILT_IN_NON_OR_PROCEDURES]) {
      const existing = await db.procedureTypes.where('builtInKey').equals(item.builtInKey).first();
      if (!existing) await db.procedureTypes.add({ ...newBaseFields(), ...item });
    }
    for (const item of BUILT_IN_TECHNIQUES) {
      const existing = await db.anesthesiaTechniques.where('key').equals(item.key).first();
      if (!existing) await db.anesthesiaTechniques.add({ ...newBaseFields(), ...item });
    }
  });
}
