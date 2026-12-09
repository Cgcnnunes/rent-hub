import type {
  MaintenanceFields,
  MaintenanceState,
  MaintenanceStatus,
} from '@rent-hub/contracts';

import type { ActivityRecord } from '../activity.ts';
import type { ExpenseRecord } from '../expenses/ports.ts';
import type { Deletion } from '../lifecycle/lifecycle-service.ts';

export interface MaintenanceRecord extends MaintenanceFields, MaintenanceState {
  accountId: string;
  createdAt: string;
  id: string;
  propertyId: string;
  updatedAt: string;
}

export interface MaintenanceFilter {
  propertyId: string | null;
  status: MaintenanceStatus | null;
}

/** An expense that is the actual cost of a maintenance record. */
export interface LinkedExpense {
  expense: ExpenseRecord;
  maintenanceId: string;
}

export interface ExpenseLink {
  accountId: string;
  expenseId: string;
  linkedAt: string;
  maintenanceId: string;
  // The property both sides must belong to.
  propertyId: string;
}

/** Tells whether a property still has maintenance records that are not deleted. */
export interface PropertyMaintenance {
  hasActive(accountId: string, propertyId: string): Promise<boolean>;
}

export interface MaintenanceRepository extends PropertyMaintenance {
  find(accountId: string, id: string): Promise<MaintenanceRecord | null>;

  // The record an expense is linked to, whether or not either is deleted.
  findLink(accountId: string, expenseId: string): Promise<string | null>;

  // Refused when the property is archived or gone.
  insert(record: MaintenanceRecord, activity: ActivityRecord): Promise<boolean>;

  // Refused when either side is gone or of another property, or the expense is already linked.
  linkExpense(link: ExpenseLink, activity: ActivityRecord): Promise<boolean>;

  list(
    accountId: string,
    filter: MaintenanceFilter,
  ): Promise<MaintenanceRecord[]>;

  // The linked expenses that are not deleted, of one record or of every record of the account.
  listExpenses(
    accountId: string,
    maintenanceId: string | null,
  ): Promise<LinkedExpense[]>;

  // Refused when the record is gone or still has documents.
  softDelete(deletion: Deletion): Promise<boolean>;

  // Refused when the link does not exist or the record is gone.
  unlinkExpense(
    accountId: string,
    maintenanceId: string,
    expenseId: string,
    activity: ActivityRecord,
  ): Promise<boolean>;

  // Refused when the record is gone or no longer has the status it was read with.
  update(
    record: MaintenanceRecord,
    previousStatus: MaintenanceStatus,
    activity: ActivityRecord,
  ): Promise<boolean>;
}
