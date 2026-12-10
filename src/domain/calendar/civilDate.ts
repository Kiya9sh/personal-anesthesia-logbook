import type { CivilDate } from '../types';

const pad = (value: number): string => String(value).padStart(2, '0');

/** Today's clinical day in the device's local time zone, as 'YYYY-MM-DD'. */
export function todayCivil(now: Date = new Date()): CivilDate {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** True when the 'YYYY-MM-DD' string names a real Gregorian day (leap years included). */
export function isRealCivilDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number);
  if (year === undefined || month === undefined || day === undefined) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
