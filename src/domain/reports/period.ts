import type { CivilDate, UUID } from '../types';
import { fromJalali, jalaliMonthLength, type JalaliDate } from '../calendar/jalali';

/** A reporting period, always resolved to an inclusive Gregorian range before any query. */
export type ReportPeriod =
  | { kind: 'day'; date: CivilDate }
  | { kind: 'gregorianMonth'; year: number; month: number }
  | { kind: 'gregorianYear'; year: number }
  | { kind: 'jalaliMonth'; year: number; month: number }
  | { kind: 'jalaliYear'; year: number }
  | { kind: 'custom'; from: CivilDate; to: CivilDate };

export interface ResolvedPeriod {
  from: CivilDate;
  to: CivilDate;
}

const pad = (value: number): string => String(value).padStart(2, '0');

function lastDayOfGregorianMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Converts a period to an inclusive Gregorian range. Jalali months and years are converted through the
 * calendar module, so a Jalali month can cross two Gregorian months.
 */
export function resolvePeriod(period: ReportPeriod): ResolvedPeriod {
  switch (period.kind) {
    case 'day':
      return { from: period.date, to: period.date };
    case 'gregorianMonth': {
      const last = lastDayOfGregorianMonth(period.year, period.month);
      return {
        from: `${period.year}-${pad(period.month)}-01`,
        to: `${period.year}-${pad(period.month)}-${pad(last)}`,
      };
    }
    case 'gregorianYear':
      return { from: `${period.year}-01-01`, to: `${period.year}-12-31` };
    case 'jalaliMonth': {
      const start: JalaliDate = { year: period.year, month: period.month, day: 1 };
      const end: JalaliDate = { year: period.year, month: period.month, day: jalaliMonthLength(period.year, period.month) };
      return { from: fromJalali(start), to: fromJalali(end) };
    }
    case 'jalaliYear': {
      const start: JalaliDate = { year: period.year, month: 1, day: 1 };
      const end: JalaliDate = { year: period.year, month: 12, day: jalaliMonthLength(period.year, 12) };
      return { from: fromJalali(start), to: fromJalali(end) };
    }
    case 'custom':
      if (period.from > period.to) throw new RangeError('The period starts after it ends');
      return { from: period.from, to: period.to };
  }
}

export type ReportGroup = 'medicalCenter' | 'procedure' | 'technique';

export interface ReportRow {
  label: string;
  /** The group's key: a center id, procedure id or technique id. Used for stable sorting and linking. */
  key: UUID | string;
  count: number;
}

/** A plain table ready for Markdown or CSV. Columns are already in display order. */
export interface ReportTable {
  title: string;
  columns: string[];
  rows: (string | number)[][];
}

export function toReportTable(title: string, group: ReportGroup, rows: ReportRow[]): ReportTable {
  const label = group === 'medicalCenter' ? 'Medical center' : group === 'procedure' ? 'Procedure' : 'Technique';
  const sorted = [...rows].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return {
    title,
    columns: [label, 'Count'],
    rows: sorted.map((row) => [row.label, row.count]),
  };
}
