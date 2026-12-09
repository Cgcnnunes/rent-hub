import type { ExpenseCategory, ExpenseFields } from '@rent-hub/contracts';

import type { ActivityRecord } from '../activity.ts';
import type { Deletion } from '../lifecycle/lifecycle-service.ts';

export interface ExpenseRecord extends ExpenseFields {
  accountId: string;
  createdAt: string;
  id: string;
  propertyId: string;
  updatedAt: string;
}

export interface ExpenseFilter {
  category: ExpenseCategory | null;
  // Both dates are included.
  from: string | null;
  propertyId: string | null;
  to: string | null;
}

/** The key a request came with, and what tells its request apart from another. */
export interface ExpenseRequestKey {
  // A use of the key before this moment no longer counts.
  expiredBefore: string;
  fingerprint: string;
  key: string;
}

export interface KeyedExpense {
  fingerprint: string;
  record: ExpenseRecord;
}

/** Tells whether a property still has expenses that are not deleted. */
export interface PropertyExpenses {
  hasActive(accountId: string, propertyId: string): Promise<boolean>;
}

export interface ExpenseRepository extends PropertyExpenses {
  find(accountId: string, id: string): Promise<ExpenseRecord | null>;

  // The expense a key recorded, even when it was deleted since.
  findByRequestKey(
    accountId: string,
    request: ExpenseRequestKey,
  ): Promise<KeyedExpense | null>;

  // Refused when the property is archived or gone, or when the key was used meanwhile.
  insert(
    record: ExpenseRecord,
    request: ExpenseRequestKey | null,
    activity: ActivityRecord,
  ): Promise<boolean>;

  list(accountId: string, filter: ExpenseFilter): Promise<ExpenseRecord[]>;

  // Refused when the expense is gone or still has documents.
  softDelete(deletion: Deletion): Promise<boolean>;

  update(record: ExpenseRecord, activity: ActivityRecord): Promise<boolean>;
}
