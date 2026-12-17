import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BaseRepository } from '../data/repositories/baseRepository';
import { MedicalCenterRepository } from '../data/repositories/medicalCenterRepository';
import { PatientRepository } from '../data/repositories/patientRepository';
import { IcuVisitRepository } from '../data/repositories/icuVisitRepository';
import { AnesthesiaCaseRepository } from '../data/repositories/anesthesiaCaseRepository';
import { NonORProcedureRepository } from '../data/repositories/nonORProcedureRepository';
import { AggregateActivityRepository } from '../data/repositories/aggregateActivityRepository';
import { ReminderRepository, reminderStatus, sortReminders } from '../data/repositories/reminderRepository';
import { addDays, todayCivil } from '../domain/calendar/civilDate';
import { createJsonBackup, readBackup, restoreBackup } from '../services/backup/backup';
import { toCsv, toMarkdown } from '../services/export/render';
import { toJalali } from '../domain/calendar/jalali';
import { resolvePeriod, toReportTable, type ReportGroup } from '../domain/reports/period';
import type { AggregateActivity, AppSettings, CivilDate, LocalizedName, MedicalCenter, Patient, PatientSex, Reminder } from '../domain/types';
import type { AppData } from './data';
import type { LogbookDb } from '../data/db/logbookDb';
import type { Editor } from './forms';
import { AggregateForm, CivilDateControl, IcuForm, NonOrForm, OrForm } from './forms';
import { groupedReport, totalsFor } from './reporting';

export type Section = 'dashboard' | 'icu' | 'or' | 'nonOr' | 'reminders' | 'settings';

function formatDate(date: CivilDate, calendar: 'jalali' | 'gregorian', language: string): string {
  if (calendar === 'jalali') {
    const converted = toJalali(date);
    return `${converted.year}/${String(converted.month).padStart(2, '0')}/${String(converted.day).padStart(2, '0')}`;
  }
  return new Date(`${date}T12:00:00`).toLocaleDateString(language === 'fa' ? 'fa-IR' : 'en-US');
}

function localizedName(name: LocalizedName | undefined, language: string): string | undefined {
  if (!name) return undefined;
  return language === 'fa' ? name.fa ?? name.en : name.en;
}

function currentMonthStart(date = new Date()): CivilDate {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

function yearStart(date = new Date()): CivilDate { return `${date.getFullYear()}-01-01`; }

function metricIcon(symbol: string) { return <span className="metric-icon" aria-hidden="true">{symbol}</span>; }

function StatCard({ title, value, symbol, detail }: { title: string; value: number; symbol: string; detail?: string }) {
  return <article className="stat-card"><div className="stat-label">{title}</div><div className="stat-value">{value.toLocaleString()}</div><div className="stat-detail">{detail}</div>{metricIcon(symbol)}</article>;
}

function EmptyState({ children }: { children: ReactNode }) { return <div className="empty-state">{children}</div>; }

function PatientLabel({ id, patients }: { id?: string; patients: Patient[] }) {
  if (!id) return <span className="muted">—</span>;
  return <span>{patients.find((patient) => patient.id === id)?.name ?? 'Patient record'}</span>;
}

interface ClinicalProps {
  db: LogbookDb;
  data: AppData;
  kind: 'icu' | 'or' | 'nonOr';
  calendar: 'jalali' | 'gregorian';
  onRefresh: () => Promise<void>;
}

interface RecordRow {
  id: string;
  date: CivilDate;
  center: string;
  description: string;
  patientId?: string;
  patientAgeYears?: number;
  patientSex?: PatientSex;
  editor: Editor;
  repository: IcuVisitRepository | AnesthesiaCaseRepository | NonORProcedureRepository;
}

function ClinicalScreen({ db, data, kind, calendar, onRefresh }: ClinicalProps) {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState<'individual' | 'aggregate'>('individual');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Editor | null>(null);
  const [search, setSearch] = useState('');
  const title = kind === 'icu' ? t('icu') : kind === 'or' ? t('or') : t('nonOr');
  const rows: RecordRow[] = useMemo(() => {
    if (kind === 'icu') return data.icuVisits.map((record) => ({
      id: record.id, date: record.visitDate, center: record.medicalCenterName,
      description: data.centers.flatMap((center) => center.icuUnits).find((unit) => unit.id === record.unitId)?.name ?? t('unit'),
      patientId: record.patientId, patientAgeYears: record.patientAgeYears, patientSex: record.patientSex,
      editor: { kind: 'icu', record }, repository: new IcuVisitRepository(db),
    }));
    if (kind === 'or') return data.anesthesiaCases.map((record) => ({
      id: record.id, date: record.caseDate, center: record.medicalCenterName,
      description: record.procedureText ?? localizedName(data.procedures.find((item) => item.id === record.procedureTypeId)?.name, i18n.language) ?? t('cases'),
      patientId: record.patientId, patientAgeYears: record.patientAgeYears, patientSex: record.patientSex,
      editor: { kind: 'or', record }, repository: new AnesthesiaCaseRepository(db),
    }));
    return data.nonORProcedures.map((record) => ({
      id: record.id, date: record.caseDate, center: record.medicalCenterName,
      description: localizedName(data.procedures.find((item) => item.id === record.procedureTypeId)?.name, i18n.language) ?? t('procedures'),
      patientId: record.patientId, patientAgeYears: record.patientAgeYears, patientSex: record.patientSex,
      editor: { kind: 'nonOr', record }, repository: new NonORProcedureRepository(db),
    }));
  }, [data, db, kind, t, i18n.language]);
  const visibleRows = rows.filter((row) => `${row.center} ${row.description} ${data.patients.find((patient) => patient.id === row.patientId)?.name ?? ''}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())).sort((a, b) => b.date.localeCompare(a.date));
  const aggregates = data.aggregates.filter((item) => item.module === (kind === 'icu' ? 'ICU' : kind === 'nonOr' ? 'NON_OR' : 'ICU') && kind !== 'or').sort((a, b) => b.scopeDate.localeCompare(a.scopeDate));
  const closeForm = () => { setShowForm(false); setEditing(null); };
  const onSaved = async () => { closeForm(); await onRefresh(); };
  const remove = async (row: RecordRow) => {
    if (!window.confirm(t('deleteConfirm'))) return;
    await row.repository.softDelete(row.id);
    await onRefresh();
  };
  const removeAggregate = async (record: AggregateActivity) => {
    if (!window.confirm(t('deleteConfirm'))) return;
    await new AggregateActivityRepository(db).softDelete(record.id);
    await onRefresh();
  };
  return <section className="screen">
    <div className="screen-heading"><div><div className="eyebrow">{t('appName')}</div><h1>{title}</h1><p>{kind === 'icu' ? 'Individual visits and daily unit counts.' : kind === 'or' ? 'Capture anesthesia cases with techniques and ASA class.' : 'Track procedures performed outside the operating room.'}</p></div>
      <button className="button button-primary" onClick={() => { setMode('individual'); setShowForm((value) => !value); setEditing(null); }}>{t('addEntry')}</button>
    </div>
    <div className="segment-control" role="tablist"><button className={mode === 'individual' ? 'selected' : ''} onClick={() => setMode('individual')}>{t('individual')}</button>{kind !== 'or' && <button className={mode === 'aggregate' ? 'selected' : ''} onClick={() => setMode('aggregate')}>{t('aggregate')}</button>}</div>
    {mode === 'individual' && (showForm || editing) && <div className="panel entry-panel"><div className="panel-heading"><div><h2>{editing ? t('edit') : t('addEntry')}</h2><p>{title}</p></div><button className="icon-button" type="button" aria-label={t('cancel')} onClick={closeForm}>×</button></div>
      {kind === 'icu' && <IcuForm key={editing?.kind === 'icu' ? editing.record.id : 'new'} db={db} data={data} calendar={calendar} editing={editing?.kind === 'icu' ? editing.record : undefined} onSaved={onSaved} onCancel={closeForm} onRefresh={onRefresh} />}
      {kind === 'or' && <OrForm key={editing?.kind === 'or' ? editing.record.id : 'new'} db={db} data={data} calendar={calendar} editing={editing?.kind === 'or' ? editing.record : undefined} onSaved={onSaved} onCancel={closeForm} onRefresh={onRefresh} />}
      {kind === 'nonOr' && <NonOrForm key={editing?.kind === 'nonOr' ? editing.record.id : 'new'} db={db} data={data} calendar={calendar} editing={editing?.kind === 'nonOr' ? editing.record : undefined} onSaved={onSaved} onCancel={closeForm} onRefresh={onRefresh} />}
    </div>}
    {mode === 'aggregate' && kind !== 'or' && <div className="panel entry-panel"><div className="panel-heading"><div><h2>{t('aggregate')}</h2><p>Add counts for patients not recorded individually.</p></div></div>
      <AggregateForm db={db} data={data} calendar={calendar} module={kind === 'icu' ? 'ICU' : 'NON_OR'} onSaved={onSaved} onCancel={() => setMode('individual')} onRefresh={onRefresh} />
    </div>}
    {mode === 'individual' ? <div className="panel records-panel"><div className="panel-heading"><div><h2>{t('recent')}</h2><p>{visibleRows.length} records</p></div><input className="search-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('search')} /></div>
      {visibleRows.length === 0 ? <EmptyState>{t('noRecords')}</EmptyState> : <div className="table-scroll"><table><thead><tr><th>{t('date')}</th><th>{t('center')}</th><th>{kind === 'icu' ? t('unit') : t('procedure')}</th><th>{t('patient')}</th><th>{t('ageShort')}</th><th>{t('sex')}</th><th></th></tr></thead><tbody>{visibleRows.map((row) => <tr key={row.id}><td>{formatDate(row.date, calendar, i18n.language)}</td><td>{row.center}</td><td>{row.description}</td><td><PatientLabel id={row.patientId} patients={data.patients} /></td><td>{row.patientAgeYears ?? t('notSet')}</td><td>{row.patientSex ? t(`sex${row.patientSex[0]!.toUpperCase()}${row.patientSex.slice(1)}`) : t('notSet')}</td><td className="row-actions"><button className="text-button" onClick={() => { setEditing(row.editor); setShowForm(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{t('edit')}</button><button className="text-button danger-text" onClick={() => void remove(row)}>{t('delete')}</button></td></tr>)}</tbody></table></div>}
    </div> : kind !== 'or' && <div className="panel records-panel"><div className="panel-heading"><div><h2>{t('aggregate')}</h2><p>{aggregates.length} count entries</p></div></div>
      {aggregates.length === 0 ? <EmptyState>{t('noRecords')}</EmptyState> : <div className="table-scroll"><table><thead><tr><th>{t('date')}</th><th>{t('center')}</th><th>{kind === 'icu' ? t('unit') : t('procedure')}</th><th>{t('count')}</th><th>{t('ageShort')}</th><th>{t('sex')}</th><th></th></tr></thead><tbody>{aggregates.map((row) => <tr key={row.id}><td>{formatDate(row.scopeDate, calendar, i18n.language)}</td><td>{data.centers.find((center) => center.id === row.medicalCenterId)?.name ?? '—'}</td><td>{kind === 'icu' ? data.centers.flatMap((center) => center.icuUnits).find((unit) => unit.id === row.scopeRefId)?.name ?? '—' : localizedName(data.procedures.find((item) => item.id === row.scopeRefId)?.name, i18n.language) ?? '—'}</td><td>{row.count}</td><td>{row.patientAgeYears ?? t('notSet')}</td><td>{row.patientSex ? t(`sex${row.patientSex[0]!.toUpperCase()}${row.patientSex.slice(1)}`) : t('notSet')}</td><td><button className="text-button danger-text" onClick={() => void removeAggregate(row)}>{t('delete')}</button></td></tr>)}</tbody></table></div>}
    </div>}
  </section>;
}

interface RemindersProps { db: LogbookDb; data: AppData; calendar: 'jalali' | 'gregorian'; onRefresh: () => Promise<void>; }

function reminderTone(reminder: Reminder): 'overdue' | 'today' | 'upcoming' | 'done' {
  const status = reminderStatus(reminder);
  return status === 'done' ? 'done' : status;
}

function ReminderRow({ reminder, data, calendar, db, onRefresh }: {
  reminder: Reminder; data: AppData; calendar: 'jalali' | 'gregorian'; db: LogbookDb; onRefresh: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const tone = reminderTone(reminder);
  const patient = data.patients.find((item) => item.id === reminder.patientId);
  const center = data.centers.find((item) => item.id === reminder.medicalCenterId);
  const toggle = () => void new ReminderRepository(db).setCompleted(reminder.id, reminder.completedAt === null).then(onRefresh);
  const remove = async () => {
    if (!window.confirm(t('deleteConfirm'))) return;
    await new ReminderRepository(db).softDelete(reminder.id);
    await onRefresh();
  };
  const label = tone === 'overdue' ? t('overdue') : tone === 'today' ? t('dueToday') : tone === 'done' ? t('done') : t('upcoming');
  return <div className={`reminder-row is-${tone}`}>
    <div className="reminder-main">
      <div className="reminder-title"><strong>{reminder.reason}</strong><span className={`reminder-chip is-${tone}`}>{label}</span></div>
      <small>{formatDate(reminder.dueDate, calendar, i18n.language)}{patient?.name ? ` · ${patient.name}` : ''}{center ? ` · ${center.name}` : ''}</small>
      {reminder.notes && <small className="reminder-notes">{reminder.notes}</small>}
    </div>
    <div className="row-actions">
      <button className="text-button" onClick={toggle}>{reminder.completedAt === null ? t('markDone') : t('reopen')}</button>
      <button className="text-button danger-text" onClick={() => void remove()}>{t('delete')}</button>
    </div>
  </div>;
}

function RemindersScreen({ db, data, calendar, onRefresh }: RemindersProps) {
  const { t } = useTranslation();
  const [showForm, setShowForm] = useState(false);
  const [reason, setReason] = useState('');
  const [dueDate, setDueDate] = useState<CivilDate>(addDays(todayCivil(), 7));
  const [patientId, setPatientId] = useState('');
  const [centerId, setCenterId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const ordered = sortReminders(data.reminders);
  const open = ordered.filter((item) => item.completedAt === null);
  const finished = ordered.filter((item) => item.completedAt !== null);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      await new ReminderRepository(db).createReminder({ reason, dueDate, patientId: patientId || undefined, medicalCenterId: centerId || undefined, notes });
      setReason(''); setNotes(''); setPatientId(''); setCenterId(''); setDueDate(addDays(todayCivil(), 7));
      setShowForm(false);
      await onRefresh();
    } catch (caught) { setError(caught instanceof Error ? caught.message : t('error')); }
    finally { setBusy(false); }
  };
  return <section className="screen">
    <div className="screen-heading"><div><div className="eyebrow">{t('appName')}</div><h1>{t('reminders')}</h1><p>{t('remindersHelp')}</p></div>
      <button className="button button-primary" onClick={() => setShowForm((value) => !value)}>{t('addReminder')}</button>
    </div>
    {showForm && <div className="panel entry-panel"><div className="panel-heading"><div><h2>{t('addReminder')}</h2></div><button className="icon-button" type="button" aria-label={t('cancel')} onClick={() => setShowForm(false)}>×</button></div>
      <form className="entry-form" onSubmit={(event) => void save(event)}>
        <div className="form-grid">
          <label className="field field-wide"><span>{t('reminderReason')}</span><input value={reason} onChange={(event) => setReason(event.target.value)} placeholder={t('reminderReasonHint')} maxLength={200} required /></label>
          <CivilDateControl label={t('reminderDue')} calendar={calendar} value={dueDate} onChange={setDueDate} allowFuture />
          <label className="field"><span>{t('patient')}</span><select value={patientId} onChange={(event) => setPatientId(event.target.value)}><option value="">{t('noPatient')}</option>{data.patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.name || 'Unnamed patient'}</option>)}</select></label>
          <label className="field"><span>{t('center')}</span><select value={centerId} onChange={(event) => setCenterId(event.target.value)}><option value="">{t('notSet')}</option>{data.centers.map((center) => <option key={center.id} value={center.id}>{center.name}</option>)}</select></label>
          <label className="field field-wide"><span>{t('notes')} <small>· {t('optional')}</small></span><input value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} /></label>
        </div>
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        <div className="form-actions"><button type="button" className="button button-quiet" onClick={() => setShowForm(false)}>{t('cancel')}</button><button className="button button-primary" type="submit" disabled={busy}>{busy ? '…' : t('saveReminder')}</button></div>
      </form>
    </div>}
    <div className="panel records-panel"><div className="panel-heading"><div><h2>{t('upcomingReminders')}</h2><p>{open.length} {t('reminders')}</p></div></div>
      {open.length === 0 ? <EmptyState>{t('noReminders')}</EmptyState> : <div className="reminder-list">{open.map((reminder) => <ReminderRow key={reminder.id} reminder={reminder} data={data} calendar={calendar} db={db} onRefresh={onRefresh} />)}</div>}
    </div>
    {finished.length > 0 && <div className="panel records-panel"><div className="panel-heading"><div><h2>{t('done')}</h2><p>{finished.length}</p></div></div>
      <div className="reminder-list">{finished.map((reminder) => <ReminderRow key={reminder.id} reminder={reminder} data={data} calendar={calendar} db={db} onRefresh={onRefresh} />)}</div>
    </div>}
  </section>;
}

interface DashboardProps { data: AppData; calendar: 'jalali' | 'gregorian'; onNavigate?: (section: Section) => void; }
function DashboardScreen({ data, calendar, onNavigate }: DashboardProps) {
  const { t, i18n } = useTranslation();
  const [chartCalendar, setChartCalendar] = useState<'jalali' | 'gregorian'>(calendar);
  const now = new Date();
  const today = todayCivil();
  const jalaliToday = toJalali(today);
  const monthRange = calendar === 'jalali'
    ? resolvePeriod({ kind: 'jalaliMonth', year: jalaliToday.year, month: jalaliToday.month })
    : resolvePeriod({ kind: 'gregorianMonth', year: now.getFullYear(), month: now.getMonth() + 1 });
  const yearRange = calendar === 'jalali'
    ? resolvePeriod({ kind: 'jalaliYear', year: jalaliToday.year })
    : resolvePeriod({ kind: 'gregorianYear', year: now.getFullYear() });
  const monthTotals = totalsFor(data, monthRange.from, today);
  const yearTotals = totalsFor(data, yearRange.from, today);
  const centerTotals = data.centers.map((center) => ({
    name: center.shortName || center.name,
    activity: totalsFor(data, yearStart(now), todayCivil(), center.id).effective,
  })).map((center) => ({ name: center.name, total: center.activity.ICU + center.activity.OR + center.activity.NON_OR }));
  const chartYear = chartCalendar === 'jalali' ? jalaliToday.year : now.getFullYear();
  const chartData = Array.from({ length: 12 }, (_, index) => {
    const date = chartCalendar === 'jalali'
      ? resolvePeriod({ kind: 'jalaliMonth', year: chartYear, month: index + 1 })
      : resolvePeriod({ kind: 'gregorianMonth', year: chartYear, month: index + 1 });
    const start = date.from;
    const end = date.to > today ? today : date.to;
    const totals = end < start ? { ICU: 0, OR: 0, NON_OR: 0 } : totalsFor(data, start, end).effective;
    const monthDate = new Date(`${start}T12:00:00Z`);
    const locale = chartCalendar === 'jalali'
      ? i18n.language === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US-u-ca-persian'
      : i18n.language === 'fa' ? 'fa-IR-u-ca-gregory' : 'en-US';
    return { month: monthDate.toLocaleDateString(locale, { month: 'short', timeZone: 'UTC' }), ICU: totals.ICU, OR: totals.OR, 'Non-OR': totals.NON_OR };
  });
  const days = Array.from({ length: 35 }, (_, index) => {
    const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() - (34 - index));
    const civil = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` as CivilDate;
    const total = totalsFor(data, civil, civil).effective;
    return { date: civil, count: total.ICU + total.OR + total.NON_OR };
  });
  const recent = [
    ...data.icuVisits.map((item) => ({ date: item.visitDate, center: item.medicalCenterName, label: t('icu'), id: item.id })),
    ...data.anesthesiaCases.map((item) => ({ date: item.caseDate, center: item.medicalCenterName, label: item.procedureText ?? localizedName(data.procedures.find((procedure) => procedure.id === item.procedureTypeId)?.name, i18n.language) ?? t('cases'), id: item.id })),
    ...data.nonORProcedures.map((item) => ({ date: item.caseDate, center: item.medicalCenterName, label: localizedName(data.procedures.find((procedure) => procedure.id === item.procedureTypeId)?.name, i18n.language) ?? t('procedures'), id: item.id })),
    ...data.aggregates.map((item) => ({ date: item.scopeDate, center: data.centers.find((center) => center.id === item.medicalCenterId)?.name ?? '—', label: `${item.count} · ${item.module === 'ICU' ? t('icu') : t('nonOr')}`, id: item.id })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const daysMax = Math.max(1, ...days.map((day) => day.count));
  const openReminders = sortReminders(data.reminders).filter((reminder) => reminder.completedAt === null).slice(0, 4);
  return <section className="screen">
    <div className="screen-heading"><div><div className="eyebrow">{t('subtitle')}</div><h1>{t('dashboard')}</h1><p>{formatDate(todayCivil(), calendar, i18n.language)}</p></div><span className="local-badge">● Local-only data</span></div>
    <div className="stats-grid"><StatCard title={t('visits')} value={monthTotals.effective.ICU} symbol="＋" detail={`${yearTotals.effective.ICU} ${t('year').toLocaleLowerCase()}`} /><StatCard title={t('cases')} value={monthTotals.effective.OR} symbol="⌕" detail={`${yearTotals.effective.OR} ${t('year').toLocaleLowerCase()}`} /><StatCard title={t('procedures')} value={monthTotals.effective.NON_OR} symbol="◉" detail={`${yearTotals.effective.NON_OR} ${t('year').toLocaleLowerCase()}`} /><StatCard title={t('totalActivity')} value={monthTotals.effective.ICU + monthTotals.effective.OR + monthTotals.effective.NON_OR} symbol="↗" detail={t('month')} /></div>
    <div className="dashboard-grid"><article className="panel chart-panel"><div className="panel-heading"><div><h2>{t('monthlyActivity')}</h2><p>{chartYear}</p></div><div className="chart-heading-tools"><div className="calendar-toggle" role="group" aria-label={t('calendar')}>
      <button type="button" aria-pressed={chartCalendar === 'gregorian'} onClick={() => setChartCalendar('gregorian')}>{t('gregorian')}</button>
      <button type="button" aria-pressed={chartCalendar === 'jalali'} onClick={() => setChartCalendar('jalali')}>{t('jalali')}</button>
    </div><span className="legend"><i className="legend-dot teal" /> ICU <i className="legend-dot blue" /> OR <i className="legend-dot gold" /> Non-OR</span></div></div>
      <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} barGap={3}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e9eeec" /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#75827f', fontSize: 12 }} /><YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#75827f', fontSize: 12 }} /><Tooltip cursor={{ fill: '#eff5f4' }} /><Bar dataKey="ICU" fill="#0c756d" radius={[4, 4, 0, 0]} /><Bar dataKey="OR" fill="#4b78a8" radius={[4, 4, 0, 0]} /><Bar dataKey="Non-OR" fill="#dda951" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
    </article><article className="panel calendar-panel"><div className="panel-heading"><div><h2>{t('activityCalendar')}</h2><p>Last 35 days</p></div></div><div className="calendar-grid">{days.map((day) => <div key={day.date} title={`${formatDate(day.date, calendar, i18n.language)} · ${day.count}`} className="calendar-cell" style={{ opacity: day.count ? 0.35 + 0.65 * day.count / daysMax : 0.18 }}><span>{new Date(`${day.date}T12:00:00`).getDate()}</span></div>)}</div><div className="calendar-foot"><span>Less</span><i /><i /><i /><i /><span>More</span></div></article>
    <article className="panel center-panel"><div className="panel-heading"><div><h2>{t('centerComparison')}</h2><p>{t('year')}</p></div></div>{centerTotals.length === 0 ? <EmptyState>{t('noCenters')}</EmptyState> : <div className="center-bars">{centerTotals.map((center) => <div className="center-bar-row" key={center.name}><span>{center.name}</span><div className="bar-track"><i style={{ width: `${Math.max(2, center.total / Math.max(1, ...centerTotals.map((item) => item.total)) * 100)}%` }} /></div><b>{center.total}</b></div>)}</div>}</article>
    <article className="panel recent-panel"><div className="panel-heading"><div><h2>{t('recent')}</h2><p>{data.icuVisits.length + data.anesthesiaCases.length + data.nonORProcedures.length + data.aggregates.length} total entries</p></div></div>{recent.length === 0 ? <EmptyState>{t('noRecords')}</EmptyState> : <div className="recent-list">{recent.map((item) => <div key={item.id} className="recent-row"><span className="recent-mark" /><div><b>{item.label}</b><small>{item.center} · {formatDate(item.date, calendar, i18n.language)}</small></div></div>)}</div>}</article>
      <article className="panel reminders-panel"><div className="panel-heading"><div><h2>{t('upcomingReminders')}</h2><p>{data.reminders.filter((item) => item.completedAt === null).length} {t('reminders')}</p></div>{onNavigate && data.reminders.length > 0 && <button className="text-button" onClick={() => onNavigate('reminders')}>{t('openReminders')}</button>}</div>
        {openReminders.length === 0 ? <EmptyState>{t('noReminders')}</EmptyState> : <div className="reminder-list">{openReminders.map((reminder) => <div key={reminder.id} className={`reminder-row is-${reminderTone(reminder)}`}><div className="reminder-main"><div className="reminder-title"><strong>{reminder.reason}</strong></div><small>{formatDate(reminder.dueDate, calendar, i18n.language)}{reminder.patientId ? ` · ${data.patients.find((patient) => patient.id === reminder.patientId)?.name ?? ''}` : ''}</small></div></div>)}</div>}
      </article></div>
    <ReportBlock data={data} calendar={calendar} />
  </section>;
}

function ReportBlock({ data, calendar }: { data: AppData; calendar: 'jalali' | 'gregorian' }) {
  const { t, i18n } = useTranslation();
  const today = todayCivil();
  const jalaliNow = toJalali(today);
  const [period, setPeriod] = useState<'daily' | 'monthly' | 'annual' | 'custom'>('monthly');
  const [group, setGroup] = useState<ReportGroup>('medicalCenter');
  const [centerId, setCenterId] = useState('');
  const [from, setFrom] = useState(currentMonthStart());
  const [to, setTo] = useState(today);
  const range = useMemo(() => {
    if (period === 'custom') return { from, to };
    if (period === 'daily') return { from: today, to: today };
    if (calendar === 'jalali') return resolvePeriod(period === 'monthly' ? { kind: 'jalaliMonth', year: jalaliNow.year, month: jalaliNow.month } : { kind: 'jalaliYear', year: jalaliNow.year });
    return resolvePeriod(period === 'monthly' ? { kind: 'gregorianMonth', year: new Date().getFullYear(), month: new Date().getMonth() + 1 } : { kind: 'gregorianYear', year: new Date().getFullYear() });
  }, [period, from, to, today, calendar, jalaliNow.year, jalaliNow.month]);
  const validRange = Boolean(range.from && range.to && range.from <= range.to);
  const totals = validRange ? totalsFor(data, range.from, range.to, centerId || undefined) : { individual: { ICU: 0, OR: 0, NON_OR: 0 }, aggregate: { ICU: 0, NON_OR: 0 }, effective: { ICU: 0, OR: 0, NON_OR: 0 } };
  const grouped = validRange ? groupedReport(data, range.from, range.to, group, centerId || undefined, i18n.language) : toReportTable('Report', group, []);
  const table = { ...grouped, title: `${t('reports')} · ${range.from} – ${range.to}`, columns: [group === 'medicalCenter' ? t('hospital') : group === 'procedure' ? t('byProcedure') : t('byTechnique'), t('count')] };
  const download = (text: string, filename: string, type: string) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div className="report-block">
    <div className="screen-heading"><div><div className="eyebrow">{t('dashboard')}</div><h2 className="block-title">{t('reports')}</h2><p>Explore activity by time, center, procedure, and technique.</p></div></div>
    <div className="panel filter-panel"><div className="form-grid report-filters"><label className="field"><span>{t('reportPeriod')}</span><select value={period} onChange={(event) => setPeriod(event.target.value as typeof period)}><option value="daily">{t('daily')}</option><option value="monthly">{t('monthly')}</option><option value="annual">{t('annual')}</option><option value="custom">{t('custom')}</option></select></label>
      {period === 'custom' && <><CivilDateControl label={t('from')} value={from} onChange={setFrom} calendar={calendar} /><CivilDateControl label={t('to')} value={to} onChange={setTo} calendar={calendar} /></>}
      <label className="field"><span>{t('groupBy')}</span><select value={group} onChange={(event) => setGroup(event.target.value as ReportGroup)}><option value="medicalCenter">{t('hospital')}</option><option value="procedure">{t('byProcedure')}</option><option value="technique">{t('byTechnique')}</option></select></label>
      <label className="field"><span>{t('center')}</span><select value={centerId} onChange={(event) => setCenterId(event.target.value)}><option value="">All centers</option>{data.centers.map((center) => <option key={center.id} value={center.id}>{center.name}</option>)}</select></label>
    </div>{validRange ? <div className="range-caption">{formatDate(range.from, calendar, i18n.language)} — {formatDate(range.to, calendar, i18n.language)}</div> : <p className="notice notice-error">Choose a valid date range.</p>}</div>
    <div className="stats-grid report-stats"><StatCard title={t('visits')} value={totals.effective.ICU} symbol="＋" /><StatCard title={t('cases')} value={totals.effective.OR} symbol="⌕" /><StatCard title={t('procedures')} value={totals.effective.NON_OR} symbol="◉" /><StatCard title={t('totalActivity')} value={totals.effective.ICU + totals.effective.OR + totals.effective.NON_OR} symbol="↗" /></div>
    <div className="panel records-panel"><div className="panel-heading"><div><h2>{t('totals')}</h2><p>{table.rows.length} groups · {range.from} – {range.to}</p></div><div className="button-row"><button className="button button-secondary" disabled={!validRange} onClick={() => download(toCsv(table), 'anesthesia-report.csv', 'text/csv;charset=utf-8')}>{t('exportCsv')}</button><button className="button button-secondary" disabled={!validRange} onClick={() => download(toMarkdown(table), 'anesthesia-report.md', 'text/markdown;charset=utf-8')}>{t('exportMarkdown')}</button></div></div>
      {table.rows.length === 0 ? <EmptyState>{t('noRecords')}</EmptyState> : <div className="table-scroll"><table><thead><tr>{table.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{table.rows.map((row, index) => <tr key={`${String(row[0])}-${index}`}>{row.map((cell, column) => <td key={`${index}-${column}`}>{cell}</td>)}</tr>)}</tbody></table></div>}
    </div>
  </div>;
}

function SettingsScreen({ db, data, version, onRefresh, onSettings, onCheckUpdates, canInstall, onInstall }: {
  db: LogbookDb; data: AppData; version: string; onRefresh: () => Promise<void>;
  onSettings: (patch: Partial<Omit<AppSettings, 'id' | 'schemaVersion' | 'updatedAt'>>) => Promise<void>;
  onCheckUpdates: () => Promise<void>; canInstall: boolean; onInstall: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const [message, setMessage] = useState('');
  const [name, setName] = useState('');
  const [patientName, setPatientName] = useState('');
  const [history, setHistory] = useState('');
  const [events, setEvents] = useState('');
  const [unitNames, setUnitNames] = useState<Record<string, string>>({});
  const [catalogName, setCatalogName] = useState('');
  const [catalogKind, setCatalogKind] = useState<'NON_OR' | 'OR_SPECIALTY' | 'OR_PROCEDURE'>('NON_OR');
  const [techniqueName, setTechniqueName] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const patients = data.patients;
  const centers = data.centers;
  const submit = async (event: FormEvent, callback: () => Promise<void>) => { event.preventDefault(); setMessage(''); try { await callback(); await onRefresh(); } catch (error) { setMessage(error instanceof Error ? error.message : t('error')); } };
  const addCenter = (event: FormEvent) => void submit(event, async () => {
    const clean = name.trim(); if (!clean) return;
    await new MedicalCenterRepository(db).create({ name: clean, shortName: clean.slice(0, 16), isActive: true, sortOrder: centers.length + 1, icuUnits: [] }); setName(''); setMessage(t('success'));
  });
  const addPatient = (event: FormEvent) => void submit(event, async () => {
    await new PatientRepository(db).createPatient({ name: patientName, pastMedicalHistory: history, events }); setPatientName(''); setHistory(''); setEvents(''); setMessage(t('success'));
  });
  const addCatalog = (event: FormEvent) => void submit(event, async () => {
    const clean = catalogName.trim(); if (!clean) return;
    await new BaseRepository(db, db.procedureTypes).create({ kind: catalogKind, name: { en: clean }, isActive: true, sortOrder: data.procedures.length + 1 }); setCatalogName(''); setMessage(t('success'));
  });
  const addTechnique = (event: FormEvent) => void submit(event, async () => {
    const clean = techniqueName.trim(); if (!clean) return;
    await new BaseRepository(db, db.anesthesiaTechniques).create({ name: { en: clean }, category: 'other', isActive: true }); setTechniqueName(''); setMessage(t('success'));
  });
  const addUnit = (event: FormEvent, center: MedicalCenter) => void submit(event, async () => {
    const clean = (unitNames[center.id] ?? '').trim(); if (!clean) return;
    await new MedicalCenterRepository(db).update(center.id, { icuUnits: [...center.icuUnits, { id: crypto.randomUUID(), name: clean, isActive: true }] });
    setUnitNames((current) => ({ ...current, [center.id]: '' })); setMessage(t('success'));
  });
  const checkUpdates = async () => {
    setMessage('Checking for updates…');
    try { await onCheckUpdates(); setMessage('Update check complete. Any available version will be offered here.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : t('error')); }
  };
  const editPatient = async (patient: Patient) => {
    const nextName = window.prompt(t('name'), patient.name ?? '');
    if (nextName === null) return;
    const nextHistory = window.prompt(t('history'), patient.pastMedicalHistory ?? '');
    if (nextHistory === null) return;
    const nextEvents = window.prompt(t('events'), patient.events ?? '');
    if (nextEvents === null) return;
    try { await new PatientRepository(db).updatePatient(patient.id, { name: nextName, pastMedicalHistory: nextHistory, events: nextEvents }); await onRefresh(); setMessage(t('success')); }
    catch (error) { setMessage(error instanceof Error ? error.message : t('error')); }
  };
  const createJsonBackupFile = () => void (async () => {
    setMessage('');
    try {
      const text = await createJsonBackup(db, version);
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `anesthesia-logbook-${todayCivil()}.json`; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(t('success'));
    } catch (error) { setMessage(error instanceof Error ? error.message : t('error')); }
  })();
  const importBackup = (event: FormEvent<HTMLFormElement>) => void submit(event, async () => {
    const form = event.currentTarget;
    const file = (form.elements.namedItem('backupFile') as HTMLInputElement | null)?.files?.[0];
    if (!file) throw new Error('Select a backup file first.');
    const opened = await readBackup(await file.text(), passphrase || undefined);
    if (restoreMode === 'replace' && !window.confirm('Replace local records with this backup?')) return;
    await restoreBackup(db, opened.stores, restoreMode);
    setMessage(t('success'));
  });
  const wipe = async () => {
    if (!window.confirm(t('deleteConfirm'))) return;
    const { wipeLocalData } = await import('./data');
    await wipeLocalData(db); await onRefresh(); setMessage(t('success'));
  };
  return <section className="screen">
    <div className="screen-heading"><div><div className="eyebrow">{t('appName')}</div><h1>{t('settings')}</h1><p>Preferences, local catalogs, and data safety.</p></div><span className="version-chip">v{version}</span></div>
    {message && <p className="notice" role="status">{message}</p>}
    <div className="settings-grid">
      <article className="panel settings-card"><div className="panel-heading"><div><h2>{t('language')} & {t('theme')}</h2><p>Personalize the app display.</p></div></div><div className="settings-controls">
        <label className="field"><span>{t('language')}</span><select value={data.settings.language} onChange={(event) => void onSettings({ language: event.target.value as 'en' | 'fa' }).then(() => i18n.changeLanguage(event.target.value))}><option value="en">English</option><option value="fa">فارسی</option></select></label>
        <label className="field"><span>{t('calendar')}</span><select value={data.settings.calendar} onChange={(event) => void onSettings({ calendar: event.target.value as 'jalali' | 'gregorian' })}><option value="jalali">{t('jalali')}</option><option value="gregorian">{t('gregorian')}</option></select></label>
        <label className="field"><span>{t('theme')}</span><select value={data.settings.theme} onChange={(event) => void onSettings({ theme: event.target.value as 'light' | 'dark' | 'system' })}><option value="system">{t('system')}</option><option value="light">{t('light')}</option><option value="dark">{t('dark')}</option></select></label>
      </div></article>
      <article className="panel settings-card"><div className="panel-heading"><div><h2>{t('manageCenters')}</h2><p>Centers and units are stored locally.</p></div></div>
        <form className="inline-form" onSubmit={addCenter}><input value={name} onChange={(event) => setName(event.target.value)} placeholder={t('center')} maxLength={80} required /><button className="button button-primary">{t('addCenter')}</button></form>
        {centers.length === 0 ? <EmptyState>{t('noCenters')}</EmptyState> : centers.map((center) => <div className="catalog-row" key={center.id}><div className="catalog-row-title"><strong>{center.name}</strong><span>{center.icuUnits.length} ICU units</span></div><div className="unit-list">{center.icuUnits.map((unit) => <span className="unit-pill" key={unit.id}>{unit.name}</span>)}</div><form className="inline-form" onSubmit={(event) => void addUnit(event, center)}><input value={unitNames[center.id] ?? ''} onChange={(event) => setUnitNames((current) => ({ ...current, [center.id]: event.target.value }))} placeholder={t('unit')} maxLength={80} /><button className="button button-small">{t('addUnit')}</button></form><div className="row-actions"><button className="text-button" onClick={() => { const next = window.prompt(t('center'), center.name); if (next?.trim()) void new MedicalCenterRepository(db).rename(center.id, next).then(onRefresh); }}>{t('edit')}</button><button className="text-button danger-text" onClick={() => void new MedicalCenterRepository(db).softDelete(center.id).then(onRefresh)}>{t('delete')}</button></div></div>)}
      </article>
      <article className="panel settings-card"><div className="panel-heading"><div><h2>{t('managePatients')}</h2><p>Name, history, and events are optional.</p></div></div><form className="stack-form" onSubmit={addPatient}><input value={patientName} onChange={(event) => setPatientName(event.target.value)} placeholder={t('name')} maxLength={120} /><textarea value={history} onChange={(event) => setHistory(event.target.value)} placeholder={t('history')} maxLength={2000} rows={2} /><textarea value={events} onChange={(event) => setEvents(event.target.value)} placeholder={t('events')} maxLength={2000} rows={2} /><button className="button button-primary">{t('addPatient')}</button></form>
        {patients.map((patient) => <div className="simple-list-row" key={patient.id}><span>{patient.name || 'Unnamed patient'}{patient.pastMedicalHistory || patient.events ? <small> · clinical notes saved</small> : null}</span><div className="row-actions"><button className="text-button" onClick={() => void editPatient(patient)}>{t('edit')}</button><button className="text-button danger-text" onClick={() => void new PatientRepository(db).softDelete(patient.id).then(onRefresh)}>{t('delete')}</button></div></div>)}
      </article>
      <article className="panel settings-card"><div className="panel-heading"><div><h2>{t('customCatalogs')}</h2><p>Built-ins remain available; custom items can be added here.</p></div></div><form className="inline-form" onSubmit={addCatalog}><select value={catalogKind} onChange={(event) => setCatalogKind(event.target.value as typeof catalogKind)}><option value="NON_OR">Non-OR procedure</option><option value="OR_SPECIALTY">OR specialty</option><option value="OR_PROCEDURE">OR procedure</option></select><input value={catalogName} onChange={(event) => setCatalogName(event.target.value)} placeholder={t('procedure')} maxLength={120} required /><button className="button button-primary">{t('addProcedure')}</button></form>
        {data.procedures.filter((item) => !item.builtInKey).map((item) => <div className="simple-list-row" key={item.id}><span>{localizedName(item.name, i18n.language)} <small>· {item.kind}</small></span><button className="text-button danger-text" onClick={() => void new BaseRepository(db, db.procedureTypes).softDelete(item.id).then(onRefresh)}>{t('delete')}</button></div>)}
        <form className="inline-form top-gap" onSubmit={addTechnique}><input value={techniqueName} onChange={(event) => setTechniqueName(event.target.value)} placeholder={t('technique')} maxLength={120} required /><button className="button button-secondary">{t('addTechnique')}</button></form>
        {data.techniques.filter((item) => !item.key).map((item) => <div className="simple-list-row" key={item.id}><span>{localizedName(item.name, i18n.language)}</span><button className="text-button danger-text" onClick={() => void new BaseRepository(db, db.anesthesiaTechniques).softDelete(item.id).then(onRefresh)}>{t('delete')}</button></div>)}
      </article>
      <article className="panel settings-card"><div className="panel-heading"><div><h2>{t('backup')}</h2><p>{t('backupWarning')}</p></div></div>
        <button className="button button-primary" onClick={createJsonBackupFile}>{t('backupCreate')}</button>
        <form className="stack-form top-gap" onSubmit={importBackup}><label className="field"><span>{t('chooseBackup')}</span><input type="file" name="backupFile" accept=".json,application/json,.plbackup,application/octet-stream" required /></label><label className="field"><span>{t('passphrase')}</span><input type="password" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} autoComplete="current-password" /></label><label className="field"><span>{t('restoreMode')}</span><select value={restoreMode} onChange={(event) => setRestoreMode(event.target.value as typeof restoreMode)}><option value="merge">{t('merge')}</option><option value="replace">{t('replace')}</option></select></label><button className="button button-secondary">{t('backupRestore')}</button></form>
      </article>
      <article className="panel settings-card"><div className="panel-heading"><div><h2>{t('privacy')}</h2><p>{t('privacyText')}</p></div></div><div className="privacy-status"><span className="privacy-dot" /> IndexedDB · local device only</div><div className="button-row top-gap">{canInstall && <button className="button button-primary" onClick={() => void onInstall()}>{t('install')}</button>}<button className="button button-secondary" onClick={() => void checkUpdates()}>{t('checkUpdates')}</button><button className="button button-danger" onClick={() => void wipe()}>{t('deleteAll')}</button></div><p className="install-help">{t('installHelp')}</p><div className="version-row"><span>{t('appVersion')}</span><strong>{version}</strong></div></article>
    </div>
  </section>;
}

export function Screen({ section, db, data, version, onRefresh, onSettings, onCheckUpdates, canInstall, onInstall, onNavigate }: {
  section: Section; db: LogbookDb; data: AppData; version: string; onRefresh: () => Promise<void>;
  onSettings: (patch: Partial<Omit<AppSettings, 'id' | 'schemaVersion' | 'updatedAt'>>) => Promise<void>;
  onCheckUpdates: () => Promise<void>; canInstall: boolean; onInstall: () => Promise<void>;
  onNavigate: (section: Section) => void;
}) {
  if (section === 'dashboard') return <DashboardScreen data={data} calendar={data.settings.calendar} onNavigate={onNavigate} />;
  if (section === 'icu') return <ClinicalScreen db={db} data={data} kind="icu" calendar={data.settings.calendar} onRefresh={onRefresh} />;
  if (section === 'or') return <ClinicalScreen db={db} data={data} kind="or" calendar={data.settings.calendar} onRefresh={onRefresh} />;
  if (section === 'nonOr') return <ClinicalScreen db={db} data={data} kind="nonOr" calendar={data.settings.calendar} onRefresh={onRefresh} />;
  if (section === 'reminders') return <RemindersScreen db={db} data={data} calendar={data.settings.calendar} onRefresh={onRefresh} />;
  return <SettingsScreen db={db} data={data} version={version} onRefresh={onRefresh} onSettings={onSettings} onCheckUpdates={onCheckUpdates} canInstall={canInstall} onInstall={onInstall} />;
}
