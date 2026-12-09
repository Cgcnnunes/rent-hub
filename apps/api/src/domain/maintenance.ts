import {
  MAINTENANCE_ESTIMATE_MAXIMUM,
  MAINTENANCE_STATUSES,
} from '@rent-hub/contracts';
import type { MaintenanceStatus } from '@rent-hub/contracts';

export const OPEN_STATUS: MaintenanceStatus = 'open';

export const COMPLETED_STATUS: MaintenanceStatus = 'completed';

const CLOSED_STATUSES: readonly MaintenanceStatus[] = [
  COMPLETED_STATUS,
  'cancelled',
];

export const PLANNED_DATE_FIELD = 'plannedDate';

export const COMPLETED_DATE_FIELD = 'completedDate';

/** A date that is missing where one is needed, or that does not fit the others. */
export interface MaintenanceProblem {
  field: typeof COMPLETED_DATE_FIELD | typeof PLANNED_DATE_FIELD;
  kind: 'invalid' | 'missing';
}

/** The status and the dates of a record, as they would be stored. */
export interface MaintenanceTiming {
  completedDate: string | null;
  plannedDate: string | null;
  reportedDate: string;
  status: MaintenanceStatus;
}

export function isMaintenanceStatus(
  value: unknown,
): value is MaintenanceStatus {
  return MAINTENANCE_STATUSES.some((status) => status === value);
}

/** An estimate is a positive number of whole cents. */
export function isMaintenanceEstimate(value: number): boolean {
  return (
    Number.isInteger(value) &&
    value > 0 &&
    value <= MAINTENANCE_ESTIMATE_MAXIMUM
  );
}

/**
 * Open and in progress change freely and can be completed or cancelled. A
 * completed or cancelled record can only be reopened, which makes it open.
 * Keeping the status is always allowed.
 */
export function canChangeStatus(
  from: MaintenanceStatus,
  to: MaintenanceStatus,
): boolean {
  return from === to || !CLOSED_STATUSES.includes(from) || to === OPEN_STATUS;
}

/**
 * Checks the dates against the status and against each other. Dates are
 * calendar days written as YYYY-MM-DD, so they compare as text.
 */
export function timingProblems(
  timing: MaintenanceTiming,
): MaintenanceProblem[] {
  const problems: MaintenanceProblem[] = [];

  const { completedDate, plannedDate, reportedDate, status } = timing;

  if (plannedDate !== null && plannedDate < reportedDate) {
    problems.push({ field: PLANNED_DATE_FIELD, kind: 'invalid' });
  }

  if (status === COMPLETED_STATUS && completedDate === null) {
    problems.push({ field: COMPLETED_DATE_FIELD, kind: 'missing' });
  }

  if (
    completedDate !== null &&
    (status !== COMPLETED_STATUS || completedDate < reportedDate)
  ) {
    problems.push({ field: COMPLETED_DATE_FIELD, kind: 'invalid' });
  }

  return problems;
}
