import { useEffect, useState, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Controller, useForm, type FieldPath, type UseFormRegister } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import type { AppData } from './data';
import type { LogbookDb } from '../data/db/logbookDb';
import type { AnesthesiaCase, AggregateActivity, CivilDate, ICUVisit, NonORProcedure, PatientDemographics, UUID } from '../domain/types';
import { addDays, todayCivil } from '../domain/calendar/civilDate';
import { fromJalali, toJalali } from '../domain/calendar/jalali';
import { aggregateInputSchema, anesthesiaCaseInputSchema, icuVisitInputSchema, nonORProcedureInputSchema } from '../domain/schemas/clinical';
import { IcuVisitRepository } from '../data/repositories/icuVisitRepository';
import { AnesthesiaCaseRepository } from '../data/repositories/anesthesiaCaseRepository';
import { NonORProcedureRepository } from '../data/repositories/nonORProcedureRepository';
import { AggregateActivityRepository } from '../data/repositories/aggregateActivityRepository';
import { MedicalCenterRepository } from '../data/repositories/medicalCenterRepository';
import { PatientRepository } from '../data/repositories/patientRepository';
import { ReminderRepository } from '../data/repositories/reminderRepository';

interface FormProps<T> {
  db: LogbookDb;
  data: AppData;
  calendar: 'jalali' | 'gregorian';
  editing?: T;
  onSaved: () => void;
  onCancel: () => void;
  /** Reloads the app snapshot after the form created a center, unit, patient or reminder. */
  onRefresh: () => Promise<void>;
}

function TextInput({ label, error, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  return <label className="field"><span>{label}</span><input {...props} />{error && <small className="field-error">{error}</small>}</label>;
}

function SelectInput({ label, error, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string }) {
  return <label className="field"><span>{label}</span><select {...props}>{children}</select>{error && <small className="field-error">{error}</small>}</label>;
}

function TextArea({ label, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return <label className="field field-wide"><span>{label}</span><textarea rows={3} {...props} /></label>;
}

export function CivilDateControl({ value, onChange, calendar, label }: { value: CivilDate; onChange: (value: CivilDate) => void; calendar: 'jalali' | 'gregorian'; label: string }) {
  const display = (date: CivilDate) => {
    if (!date) return '';
    if (calendar === 'gregorian') return date;
    const result = toJalali(date);
    return `${result.year}/${String(result.month).padStart(2, '0')}/${String(result.day).padStart(2, '0')}`;
  };
  const [draft, setDraft] = useState(display(value));
  useEffect(() => { if (value) setDraft(display(value)); }, [value, calendar]);
  return <label className="field"><span>{label}{calendar === 'jalali' ? ' · YYYY/MM/DD' : ''}</span>
    <input type={calendar === 'gregorian' ? 'date' : 'text'} inputMode={calendar === 'jalali' ? 'numeric' : undefined}
      placeholder={calendar === 'jalali' ? '1404/01/01' : undefined} value={draft}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        try {
          if (calendar === 'gregorian') onChange(next as CivilDate);
          else {
            const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(next);
            if (!match) { onChange('' as CivilDate); return; }
            onChange(fromJalali({ year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }));
          }
        } catch { onChange('' as CivilDate); }
      }} required />
  </label>;
}

function FormActions({ onCancel, submitLabel }: { onCancel: () => void; submitLabel: string }) {
  const { t } = useTranslation();
  return <div className="form-actions"><button type="button" className="button button-quiet" onClick={onCancel}>{t('cancel')}</button><button className="button button-primary" type="submit">{submitLabel}</button></div>;
}

function SubmissionError({ children }: { children?: string }) {
  return children ? <p className="notice notice-error" role="alert">{children}</p> : null;
}

/** A one-line form shown under a select, so a missing center, unit or patient can be added without leaving the entry. */
function InlineAdd({ label, placeholder, cta, onAdd }: { label: string; placeholder: string; cta: string; onAdd: (name: string) => Promise<void> }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!open) return <button type="button" className="inline-add-toggle" onClick={() => setOpen(true)}>+ {label}</button>;
  const submit = async () => {
    if (!value.trim() || busy) return;
    setBusy(true); setError('');
    try { await onAdd(value.trim()); setValue(''); setOpen(false); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('error')); }
    finally { setBusy(false); }
  };
  return <div className="inline-add">
    <input value={value} placeholder={placeholder} maxLength={120} onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void submit(); } }} />
    <button type="button" className="button button-small" disabled={busy} onClick={() => void submit()}>{cta}</button>
    <button type="button" className="icon-button" aria-label={t('cancel')} onClick={() => { setOpen(false); setValue(''); setError(''); }}>×</button>
    {error && <small className="field-error">{error}</small>}
  </div>;
}

/** Center select with an inline "new center" form. */
function CenterField({ data, db, value, onChange, onRefresh, error, id = 'center-field' }: {
  data: AppData; db: LogbookDb; value: string; onChange: (id: string) => void; onRefresh: () => Promise<void>; error?: string; id?: string;
}) {
  const { t } = useTranslation();
  const addCenter = async (name: string) => {
    const created = await new MedicalCenterRepository(db).create({ name, shortName: name.slice(0, 16), isActive: true, sortOrder: data.centers.length + 1, icuUnits: [] });
    await onRefresh();
    onChange(created.id);
  };
  return <div className="field"><label htmlFor={id}>{t('center')}</label>
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
      {data.centers.length === 0 && <option value="">{t('chooseCenter')}</option>}
      {data.centers.map((center) => <option key={center.id} value={center.id}>{center.name}</option>)}
    </select>
    {error && <small className="field-error">{error}</small>}
    <InlineAdd label={t('addCenterInline')} placeholder={t('center')} cta={t('addInline')} onAdd={addCenter} />
  </div>;
}

/** ICU unit select for the chosen center, with an inline "new unit" form that appends to that center. */
function UnitField({ data, db, centerId, value, onChange, onRefresh, error, id = 'unit-field' }: {
  data: AppData; db: LogbookDb; centerId: string; value: string; onChange: (id: string) => void; onRefresh: () => Promise<void>; error?: string; id?: string;
}) {
  const { t } = useTranslation();
  const center = data.centers.find((item) => item.id === centerId);
  const units = center?.icuUnits.filter((unit) => unit.isActive) ?? [];
  const addUnit = async (name: string) => {
    if (!center) throw new Error(t('chooseCenter'));
    const unit = { id: crypto.randomUUID(), name, isActive: true };
    await new MedicalCenterRepository(db).update(center.id, { icuUnits: [...center.icuUnits, unit] });
    await onRefresh();
    onChange(unit.id);
  };
  return <div className="field"><label htmlFor={id}>{t('unit')}</label>
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
      {units.length === 0 && <option value="">{t('chooseUnit')}</option>}
      {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
    </select>
    {error && <small className="field-error">{error}</small>}
    {center && <InlineAdd label={t('addUnitInline')} placeholder={t('unit')} cta={t('addInline')} onAdd={addUnit} />}
  </div>;
}

/** Patient select with an optional name typed inline; a name alone creates the patient record. */
function PatientField({ data, db, value, onChange, onRefresh, id = 'patient-field' }: {
  data: AppData; db: LogbookDb; value: string | undefined; onChange: (id: UUID | undefined) => void; onRefresh: () => Promise<void>; id?: string;
}) {
  const { t } = useTranslation();
  const addPatient = async (name: string) => {
    const created = await new PatientRepository(db).createPatient({ name });
    await onRefresh();
    onChange(created.id);
  };
  return <div className="field"><label htmlFor={id}>{t('patient')}</label>
    <select id={id} value={value ?? ''} onChange={(event) => onChange(event.target.value || undefined)}>
      <option value="">{t('noPatient')}</option>
      {data.patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.name || 'Unnamed patient'}</option>)}
    </select>
    <InlineAdd label={t('addPatientInline')} placeholder={t('patientNameInline')} cta={t('addInline')} onAdd={addPatient} />
  </div>;
}

export interface PendingReminder {
  reminder: { reason: string; dueDate: CivilDate; notes?: string };
  created: boolean;
}

/**
 * The optional follow-up block of a clinical form. It does not write anything itself: the entry's own
 * save writes the reminder afterwards, so a failed save never leaves an orphan reminder behind.
 */
function ReminderFields({ calendar, value, onChange }: {
  calendar: 'jalali' | 'gregorian';
  value: PendingReminder;
  onChange: (next: PendingReminder) => void;
}) {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(value.created || Boolean(value.reminder.reason));
  const toggle = (next: boolean) => {
    setEnabled(next);
    onChange({ ...value, created: next, reminder: next ? { reason: '', dueDate: addDays(todayCivil(), 7) } : { reason: '', dueDate: '' } });
  };
  return <div className="reminder-block">
    <label className="check-field"><input type="checkbox" checked={enabled} onChange={(event) => toggle(event.target.checked)} /><span>{t('reminder')} <small>· {t('reminderHelp')}</small></span></label>
    {enabled && <div className="form-grid">
      <label className="field"><span>{t('reminderReason')}</span>
        <input value={value.reminder.reason} placeholder={t('reminderReasonHint')} maxLength={200}
          onChange={(event) => onChange({ ...value, reminder: { ...value.reminder, reason: event.target.value } })} />
      </label>
      <CivilDateControl label={t('reminderDue')} calendar={calendar} value={value.reminder.dueDate}
        onChange={(dueDate) => onChange({ ...value, reminder: { ...value.reminder, dueDate } })} />
      <label className="field field-wide"><span>{t('notes')} <small>· {t('optional')}</small></span>
        <input value={value.reminder.notes ?? ''} maxLength={2000}
          onChange={(event) => onChange({ ...value, reminder: { ...value.reminder, notes: event.target.value } })} />
      </label>
    </div>}
  </div>;
}

function emptyReminder(): PendingReminder { return { reminder: { reason: '', dueDate: '' }, created: false }; }

/** Optional age and sex, typed straight into the entry. They are saved on the record, not on the patient. */
function DemographicFields<T extends PatientDemographics>({ register }: { register: UseFormRegister<T> }) {
  const { t } = useTranslation();
  return <>
    <label className="field"><span>{t('age')} <small>· {t('optional')}</small></span>
      <input type="number" inputMode="numeric" min="0" max="130" placeholder="—" {...register('patientAgeYears' as FieldPath<T>, { setValueAs: (value: string) => value === '' ? undefined : Number(value) })} />
    </label>
    <label className="field"><span>{t('sex')} <small>· {t('optional')}</small></span>
      <select {...register('patientSex' as FieldPath<T>, { setValueAs: (value: string) => value || undefined })}>
        <option value="">—</option>
        <option value="female">{t('sexFemale')}</option>
        <option value="male">{t('sexMale')}</option>
        <option value="other">{t('sexOther')}</option>
      </select>
    </label>
  </>;
}

/** Writes the optional reminder once the entry it belongs to has been saved. */
async function savePendingReminder(db: LogbookDb, pending: PendingReminder, context: {
  patientId?: UUID; medicalCenterId?: UUID; sourceKind: 'icu' | 'or' | 'nonOr'; sourceId: UUID;
}): Promise<void> {
  if (!pending.created || !pending.reminder.reason.trim() || !pending.reminder.dueDate) return;
  await new ReminderRepository(db).createReminder({
    reason: pending.reminder.reason,
    dueDate: pending.reminder.dueDate,
    notes: pending.reminder.notes,
    sourceKind: context.sourceKind,
    sourceId: context.sourceId,
    patientId: context.patientId,
    medicalCenterId: context.medicalCenterId,
  });
}

export function IcuForm(props: FormProps<ICUVisit>) {
  const { t } = useTranslation();
  const { db, data, calendar, editing, onSaved, onCancel, onRefresh } = props;
  const form = useForm<z.infer<typeof icuVisitInputSchema>>({ resolver: zodResolver(icuVisitInputSchema), defaultValues: editing ? {
    medicalCenterId: editing.medicalCenterId, unitId: editing.unitId, visitDate: editing.visitDate,
    patientId: editing.patientId, patientAgeYears: editing.patientAgeYears, patientSex: editing.patientSex,
    clinicalNotes: editing.clinicalNotes ?? '',
  } : { medicalCenterId: data.centers[0]?.id ?? '', unitId: data.centers[0]?.icuUnits[0]?.id ?? '', visitDate: todayCivil(), patientId: undefined, patientAgeYears: undefined, patientSex: undefined, clinicalNotes: '' } });
  const { register, handleSubmit, control, setValue, formState: { errors, isSubmitting } } = form;
  const [submitError, setSubmitError] = useState('');
  const [reminder, setReminder] = useState<PendingReminder>(emptyReminder);
  const selectedCenterId = form.watch('medicalCenterId');
  const selectedUnitId = form.watch('unitId');
  const selectedCenter = data.centers.find((center) => center.id === selectedCenterId);
  useEffect(() => {
    if (selectedCenter && !selectedCenter.icuUnits.some((unit) => unit.id === selectedUnitId && unit.isActive)) {
      setValue('unitId', selectedCenter.icuUnits.find((unit) => unit.isActive)?.id ?? '');
    }
  }, [selectedCenter?.id, selectedUnitId, data, setValue]);
  const submit = handleSubmit(async (input) => {
    try {
      const repo = new IcuVisitRepository(db);
      const saved = editing ? await repo.updateVisit(editing.id, input) : await repo.createVisit(input);
      await savePendingReminder(db, reminder, { patientId: saved.patientId, medicalCenterId: saved.medicalCenterId, sourceKind: 'icu', sourceId: saved.id });
      onSaved();
    } catch (error) { setSubmitError(error instanceof Error ? error.message : t('error')); }
  });
  return <form className="entry-form" onSubmit={submit}>
    <div className="form-grid">
      <Controller control={control} name="medicalCenterId" render={({ field }) => <CenterField data={data} db={db} value={field.value} onChange={field.onChange} onRefresh={onRefresh} error={errors.medicalCenterId?.message} />} />
      <Controller control={control} name="unitId" render={({ field }) => <UnitField data={data} db={db} centerId={selectedCenterId} value={field.value} onChange={field.onChange} onRefresh={onRefresh} error={errors.unitId?.message} />} />
      <Controller control={control} name="visitDate" render={({ field }) => <CivilDateControl label={t('date')} calendar={calendar} value={field.value} onChange={field.onChange} />} />
      <Controller control={control} name="patientId" render={({ field }) => <PatientField data={data} db={db} value={field.value} onChange={field.onChange} onRefresh={onRefresh} />} />
      <DemographicFields register={register} />
      <TextArea label={t('notes')} {...register('clinicalNotes')} />
    </div>
    <ReminderFields calendar={calendar} value={reminder} onChange={setReminder} />
    <SubmissionError>{submitError}</SubmissionError>
    <FormActions onCancel={onCancel} submitLabel={isSubmitting ? '…' : reminder.created && reminder.reminder.reason.trim() ? t('saveReminder') : t('save')} />
  </form>;
}

export function OrForm(props: FormProps<AnesthesiaCase>) {
  const { t, i18n } = useTranslation();
  const { db, data, calendar, editing, onSaved, onCancel, onRefresh } = props;
  const form = useForm<z.infer<typeof anesthesiaCaseInputSchema>>({ resolver: zodResolver(anesthesiaCaseInputSchema), defaultValues: editing ? {
    medicalCenterId: editing.medicalCenterId, caseDate: editing.caseDate, patientId: editing.patientId,
    patientAgeYears: editing.patientAgeYears, patientSex: editing.patientSex,
    specialtyId: editing.specialtyId, procedureTypeId: editing.procedureTypeId, procedureText: editing.procedureText,
    techniqueIds: editing.techniqueIds, asaClass: editing.asaClass, urgency: editing.urgency,
    durationMinutes: editing.durationMinutes, notes: editing.notes ?? '',
  } : { medicalCenterId: data.centers[0]?.id ?? '', caseDate: todayCivil(), patientId: undefined,
    patientAgeYears: undefined, patientSex: undefined,
    specialtyId: data.procedures.find((item) => item.kind === 'OR_SPECIALTY')?.id ?? '', procedureTypeId: undefined,
    procedureText: '', techniqueIds: data.techniques.filter((item) => item.isActive).slice(0, 1).map((item) => item.id),
    asaClass: 1, urgency: 'elective', durationMinutes: undefined, notes: '' } });
  const { register, handleSubmit, control, formState: { errors, isSubmitting } } = form;
  const [submitError, setSubmitError] = useState('');
  const [reminder, setReminder] = useState<PendingReminder>(emptyReminder);
  const submit = handleSubmit(async (input) => {
    try {
      const repo = new AnesthesiaCaseRepository(db);
      const saved = editing ? await repo.updateCase(editing.id, input) : await repo.createCase(input);
      await savePendingReminder(db, reminder, { patientId: saved.patientId, medicalCenterId: saved.medicalCenterId, sourceKind: 'or', sourceId: saved.id });
      onSaved();
    } catch (error) { setSubmitError(error instanceof Error ? error.message : t('error')); }
  });
  const specialties = data.procedures.filter((item) => item.kind === 'OR_SPECIALTY' && item.isActive);
  const procedures = data.procedures.filter((item) => item.kind === 'OR_PROCEDURE' && item.isActive);
  return <form className="entry-form" onSubmit={submit}>
    <div className="form-grid">
      <Controller control={control} name="medicalCenterId" render={({ field }) => <CenterField data={data} db={db} value={field.value} onChange={field.onChange} onRefresh={onRefresh} error={errors.medicalCenterId?.message} />} />
      <Controller control={control} name="caseDate" render={({ field }) => <CivilDateControl label={t('date')} calendar={calendar} value={field.value} onChange={field.onChange} />} />
      <SelectInput label={t('specialty')} {...register('specialtyId')} error={errors.specialtyId?.message}>
        {specialties.map((item) => <option key={item.id} value={item.id}>{i18n.language === 'fa' ? item.name.fa ?? item.name.en : item.name.en}</option>)}
      </SelectInput>
      <SelectInput label={t('procedure')} {...register('procedureTypeId', { setValueAs: (value: string) => value || undefined })}>
        <option value="">{t('procedureText')}</option>{procedures.map((item) => <option key={item.id} value={item.id}>{i18n.language === 'fa' ? item.name.fa ?? item.name.en : item.name.en}</option>)}
      </SelectInput>
      <TextInput label={t('procedureText')} {...register('procedureText', { setValueAs: (value: string) => value.trim() || undefined })} />
      <Controller control={control} name="patientId" render={({ field }) => <PatientField data={data} db={db} value={field.value} onChange={field.onChange} onRefresh={onRefresh} />} />
      <label className="field field-wide"><span>{t('technique')}</span><select multiple size={Math.min(4, Math.max(data.techniques.length, 2))} {...register('techniqueIds')}>
        {data.techniques.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{i18n.language === 'fa' ? item.name.fa ?? item.name.en : item.name.en}</option>)}
      </select><small>Use Ctrl/Command to select more than one.</small></label>
      <SelectInput label={t('asa')} {...register('asaClass', { valueAsNumber: true })} error={errors.asaClass?.message}>
        {[1, 2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>ASA {value}</option>)}
      </SelectInput>
      <SelectInput label={t('urgency')} {...register('urgency')}><option value="elective">{t('elective')}</option><option value="emergency">{t('emergency')}</option></SelectInput>
      <TextInput label={t('duration')} type="number" min="1" max="1440" {...register('durationMinutes', { setValueAs: (value: string) => value === '' ? undefined : Number(value) })} />
      <DemographicFields register={register} />
      <TextArea label={t('notes')} {...register('notes')} />
    </div>
    <ReminderFields calendar={calendar} value={reminder} onChange={setReminder} />
    <SubmissionError>{submitError || errors.root?.message}</SubmissionError>
    <FormActions onCancel={onCancel} submitLabel={isSubmitting ? '…' : t('save')} />
  </form>;
}

export function NonOrForm(props: FormProps<NonORProcedure>) {
  const { t, i18n } = useTranslation();
  const { db, data, calendar, editing, onSaved, onCancel, onRefresh } = props;
  const options = data.procedures.filter((item) => item.kind === 'NON_OR' && item.isActive);
  const form = useForm<z.infer<typeof nonORProcedureInputSchema>>({ resolver: zodResolver(nonORProcedureInputSchema), defaultValues: editing ? {
    medicalCenterId: editing.medicalCenterId, procedureTypeId: editing.procedureTypeId, caseDate: editing.caseDate,
    patientId: editing.patientId, patientAgeYears: editing.patientAgeYears, patientSex: editing.patientSex,
    techniqueIds: editing.techniqueIds ?? [], asaClass: editing.asaClass,
    durationMinutes: editing.durationMinutes, notes: editing.notes ?? '',
  } : { medicalCenterId: data.centers[0]?.id ?? '', procedureTypeId: options[0]?.id ?? '', caseDate: todayCivil(),
    patientId: undefined, patientAgeYears: undefined, patientSex: undefined,
    techniqueIds: [], asaClass: undefined, durationMinutes: undefined, notes: '' } });
  const { register, handleSubmit, control, formState: { errors, isSubmitting } } = form;
  const [submitError, setSubmitError] = useState('');
  const [reminder, setReminder] = useState<PendingReminder>(emptyReminder);
  const submit = handleSubmit(async (input) => {
    try {
      const repo = new NonORProcedureRepository(db);
      const saved = editing ? await repo.updateProcedure(editing.id, input) : await repo.createProcedure(input);
      await savePendingReminder(db, reminder, { patientId: saved.patientId, medicalCenterId: saved.medicalCenterId, sourceKind: 'nonOr', sourceId: saved.id });
      onSaved();
    } catch (error) { setSubmitError(error instanceof Error ? error.message : t('error')); }
  });
  return <form className="entry-form" onSubmit={submit}>
    <div className="form-grid">
      <Controller control={control} name="medicalCenterId" render={({ field }) => <CenterField data={data} db={db} value={field.value} onChange={field.onChange} onRefresh={onRefresh} error={errors.medicalCenterId?.message} />} />
      <Controller control={control} name="caseDate" render={({ field }) => <CivilDateControl label={t('date')} calendar={calendar} value={field.value} onChange={field.onChange} />} />
      <SelectInput label={t('procedure')} {...register('procedureTypeId')} error={errors.procedureTypeId?.message}>
        {options.map((item) => <option key={item.id} value={item.id}>{i18n.language === 'fa' ? item.name.fa ?? item.name.en : item.name.en}</option>)}
      </SelectInput>
      <Controller control={control} name="patientId" render={({ field }) => <PatientField data={data} db={db} value={field.value} onChange={field.onChange} onRefresh={onRefresh} />} />
      <label className="field field-wide"><span>{t('technique')}</span><select multiple size={Math.min(4, Math.max(data.techniques.length, 2))} {...register('techniqueIds')}>
        {data.techniques.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{i18n.language === 'fa' ? item.name.fa ?? item.name.en : item.name.en}</option>)}
      </select></label>
      <SelectInput label={t('asa')} {...register('asaClass', { setValueAs: (value: string) => value ? Number(value) : undefined })}>
        <option value="">—</option>{[1, 2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>ASA {value}</option>)}
      </SelectInput>
      <TextInput label={t('duration')} type="number" min="1" max="1440" {...register('durationMinutes', { setValueAs: (value: string) => value === '' ? undefined : Number(value) })} />
      <DemographicFields register={register} />
      <TextArea label={t('notes')} {...register('notes')} />
    </div>
    <ReminderFields calendar={calendar} value={reminder} onChange={setReminder} />
    <SubmissionError>{submitError}</SubmissionError>
    <FormActions onCancel={onCancel} submitLabel={isSubmitting ? '…' : t('save')} />
  </form>;
}

export function AggregateForm({ db, data, calendar, module, onSaved, onCancel, onRefresh }: Omit<FormProps<AggregateActivity>, 'editing'> & { module: 'ICU' | 'NON_OR' }) {
  const { t, i18n } = useTranslation();
  const scopes = module === 'ICU' ? data.centers.flatMap((center) => center.icuUnits.filter((unit) => unit.isActive).map((unit) => ({ id: unit.id, label: `${center.name} · ${unit.name}`, centerId: center.id }))) : data.procedures.filter((item) => item.kind === 'NON_OR' && item.isActive).map((item) => ({ id: item.id, label: i18n.language === 'fa' ? item.name.fa ?? item.name.en : item.name.en, centerId: '' }));
  const [submitError, setSubmitError] = useState('');
  const form = useForm<z.infer<typeof aggregateInputSchema>>({ resolver: zodResolver(aggregateInputSchema), defaultValues: {
    module, medicalCenterId: data.centers[0]?.id ?? '', scopeDate: todayCivil(), scopeRefId: scopes[0]?.id ?? '', count: 1, notes: '',
  } });
  const { register, handleSubmit, control, watch, setValue, formState: { errors, isSubmitting } } = form;
  const selectedCenterId = watch('medicalCenterId');
  const visibleScopes = module === 'ICU' ? scopes.filter((scope) => scope.centerId === selectedCenterId) : scopes;
  useEffect(() => { if (!visibleScopes.some((scope) => scope.id === watch('scopeRefId'))) setValue('scopeRefId', visibleScopes[0]?.id ?? ''); }, [selectedCenterId, module]);
  const submit = handleSubmit(async (input) => {
    try { await new AggregateActivityRepository(db).createAggregate(input); onSaved(); }
    catch (error) { setSubmitError(error instanceof Error ? error.message : t('error')); }
  });
  return <form className="entry-form" onSubmit={submit}>
    <div className="form-grid">
      <Controller control={control} name="medicalCenterId" render={({ field }) => <CenterField data={data} db={db} value={field.value} onChange={field.onChange} onRefresh={onRefresh} error={errors.medicalCenterId?.message} />} />
      {module === 'ICU' ? <div className="field"><span>{t('unit')}</span>
        <select value={watch('scopeRefId')} onChange={(event) => setValue('scopeRefId', event.target.value)}>
          {visibleScopes.map((scope) => <option key={scope.id} value={scope.id}>{scope.label}</option>)}
        </select>
        {errors.scopeRefId?.message && <small className="field-error">{errors.scopeRefId.message}</small>}
        {(() => {
          const center = data.centers.find((item) => item.id === selectedCenterId);
          if (!center) return null;
          return <InlineAdd label={t('addUnitInline')} placeholder={t('unit')} cta={t('addInline')} onAdd={async (name) => {
            const unit = { id: crypto.randomUUID(), name, isActive: true };
            await new MedicalCenterRepository(db).update(center.id, { icuUnits: [...center.icuUnits, unit] });
            await onRefresh();
            setValue('scopeRefId', unit.id);
          }} />;
        })()}
      </div> : <SelectInput label={t('procedure')} {...register('scopeRefId')} error={errors.scopeRefId?.message}>
        {visibleScopes.map((scope) => <option key={scope.id} value={scope.id}>{scope.label}</option>)}
      </SelectInput>}
      <Controller control={control} name="scopeDate" render={({ field }) => <CivilDateControl label={t('date')} calendar={calendar} value={field.value} onChange={field.onChange} />} />
      <TextInput label={t('count')} type="number" min="0" max="5000" {...register('count', { valueAsNumber: true })} error={errors.count?.message} />
      <DemographicFields register={register} />
      <TextArea label={t('notes')} {...register('notes')} />
    </div>
    <SubmissionError>{submitError}</SubmissionError>
    <FormActions onCancel={onCancel} submitLabel={isSubmitting ? '…' : t('save')} />
  </form>;
}

export type Editor =
  | { kind: 'icu'; record: ICUVisit }
  | { kind: 'or'; record: AnesthesiaCase }
  | { kind: 'nonOr'; record: NonORProcedure };

