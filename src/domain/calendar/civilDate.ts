import type { CivilDate } from '../types';

const pad = (value: number): string => String(value).padStart(2, '0');

/** Today's clinical day in the device's local time zone, as 'YYYY-MM-DD'. */
export function todayCivil(now: Date = new Date()): CivilDate {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Moves a clinical day by whole days, forwards or backwards, without a time zone. */
export function addDays(date: CivilDate, days: number): CivilDate {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** True when the 'YYYY-MM-DD' string names a real Gregorian day (leap years included). */
export function isRealCivilDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number);
  if (year === undefined || month === undefined || day === undefined) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
