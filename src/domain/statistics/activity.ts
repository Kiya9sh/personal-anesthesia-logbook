import type { CivilDate, Module, UUID } from '../types';

export type ActivityKind = 'ICU' | 'OR' | 'NON_OR';

/** One individually recorded ICU visit, OR case or non-OR procedure. */
export interface IndividualRow {
  kind: ActivityKind;
  medicalCenterId: UUID;
  date: CivilDate;
  isDeleted: 0 | 1;
}

/** A declared count of patients for one scope who were not entered individually. */
export interface AggregateRow {
  module: Module;
  medicalCenterId: UUID;
  date: CivilDate;
  count: number;
  isDeleted: 0 | 1;
}

export interface ActivitySource {
  individual: IndividualRow[];
  aggregates: AggregateRow[];
}

/** Both ends are inclusive. Dates are 'YYYY-MM-DD', so string comparison is chronological. */
export interface ActivityFilter {
  from: CivilDate;
  to: CivilDate;
  medicalCenterId?: UUID;
}

export interface ActivityTotals {
  individual: Record<ActivityKind, number>;
  aggregate: Record<Module, number>;
  /** Individual plus aggregate (rule R3). OR has no aggregate form, so its effective count is its individual count. */
  effective: Record<ActivityKind, number>;
}

function inFilter(row: { medicalCenterId: UUID; date: CivilDate; isDeleted: 0 | 1 }, filter: ActivityFilter): boolean {
  return (
    row.isDeleted === 0 &&
    row.date >= filter.from &&
    row.date <= filter.to &&
    (filter.medicalCenterId === undefined || row.medicalCenterId === filter.medicalCenterId)
  );
}

/**
 * The single source of activity numbers (rule R6). Deleted rows are ignored, and individual and
 * aggregate counts are added, never compared (rule R3).
 */
export function computeActivity(source: ActivitySource, filter: ActivityFilter): ActivityTotals {
  if (filter.from > filter.to) throw new RangeError('The period starts after it ends');
  const individual: Record<ActivityKind, number> = { ICU: 0, OR: 0, NON_OR: 0 };
  const aggregate: Record<Module, number> = { ICU: 0, NON_OR: 0 };
  for (const row of source.individual) {
    if (inFilter(row, filter)) individual[row.kind] += 1;
  }
  for (const row of source.aggregates) {
    if (inFilter(row, filter)) aggregate[row.module] += row.count;
  }
  return {
    individual,
    aggregate,
    effective: {
      ICU: individual.ICU + aggregate.ICU,
      OR: individual.OR,
      NON_OR: individual.NON_OR + aggregate.NON_OR,
    },
  };
}
