import type { CivilDate } from '../types';

/** A Jalali (Persian) calendar date. */
export interface JalaliDate {
  year: number;
  month: number;
  day: number;
}

const DAY_MS = 86_400_000;
const MAX_SEARCH_STEPS = 10;
/** Latin digits with the Persian calendar. Storage stays Gregorian; this formatter only converts. */
const persianFormatter = new Intl.DateTimeFormat('en-u-ca-persian', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  timeZone: 'UTC',
});

function partValue(parts: Intl.DateTimeFormatPart[], type: 'year' | 'month' | 'day'): number {
  const part = parts.find((candidate) => candidate.type === type);
  if (!part) throw new Error(`Persian calendar part "${type}" is missing`);
  return Number(part.value);
}

function civilToUtc(civil: CivilDate): Date {
  const [year, month, day] = civil.split('-').map(Number);
  return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
}

function utcToCivil(date: Date): CivilDate {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const ordinal = ({ year, month, day }: JalaliDate): number => year * 10000 + month * 100 + day;

/** Days from 1 Farvardin to the first day of the month. Months 1 to 6 have 31 days, months 7 to 11 have 30. */
function monthStartOffset(month: number): number {
  return month <= 7 ? (month - 1) * 31 : 186 + (month - 7) * 30;
}

export function toJalali(civil: CivilDate): JalaliDate {
  const parts = persianFormatter.formatToParts(civilToUtc(civil));
  return { year: partValue(parts, 'year'), month: partValue(parts, 'month'), day: partValue(parts, 'day') };
}

export function fromJalali(jalali: JalaliDate): CivilDate {
  const { year, month, day } = jalali;
  if (month < 1 || month > 12 || day < 1 || day > 31) throw new RangeError(`Invalid Jalali date ${year}/${month}/${day}`);
  // 1 Farvardin falls on 19 to 21 March, so this estimate is within two days of the answer.
  let candidate = new Date(Date.UTC(year + 621, 2, 21) + (monthStartOffset(month) + day - 1) * DAY_MS);
  for (let step = 0; step < MAX_SEARCH_STEPS; step += 1) {
    const comparison = ordinal(toJalali(utcToCivil(candidate))) - ordinal(jalali);
    if (comparison === 0) return utcToCivil(candidate);
    candidate = new Date(candidate.getTime() - Math.sign(comparison) * DAY_MS);
  }
  // An impossible date, such as 31 Mehr, never matches and ends up here.
  throw new RangeError(`Invalid Jalali date ${year}/${month}/${day}`);
}

export function jalaliMonthLength(year: number, month: number): number {
  if (month < 1 || month > 12) throw new RangeError(`Invalid Jalali month ${month}`);
  if (month <= 6) return 31;
  if (month <= 11) return 30;
  // Esfand's last day is the day before the next year's 1 Farvardin.
  const nextNowruz = civilToUtc(fromJalali({ year: year + 1, month: 1, day: 1 }));
  return toJalali(utcToCivil(new Date(nextNowruz.getTime() - DAY_MS))).day;
}

export function isLeapJalali(year: number): boolean {
  return jalaliMonthLength(year, 12) === 30;
}
