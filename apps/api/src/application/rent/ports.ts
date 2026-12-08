import type {
  DatePeriod,
  PaymentMethod,
  RentHistoryEntry,
} from '@rent-hub/contracts';

import type { ActivityRecord } from '../activity.ts';
import type { Deletion } from '../lifecycle/lifecycle-service.ts';

export interface ExpectedRentRecord extends DatePeriod {
  amount: number;
  createdAt: string;
  dueDate: string;
  id: string;
  note: string | null;
  updatedAt: string;
}

export interface ReceiptRecord {
  amount: number;
  createdAt: string;
  id: string;
  method: PaymentMethod | null;
  note: string | null;
  receivedDate: string;
  updatedAt: string;
}

export interface AllocationRecord {
  amount: number;
  expectedRentId: string;
  receiptId: string;
}

export interface ReductionRecord {
  amount: number;
  createdAt: string;
  expectedRentId: string;
  explanation: string;
  id: string;
  updatedAt: string;
}

// Every rent record of one contract, read together, with the version they were read at.
export interface LedgerRecord {
  allocations: AllocationRecord[];
  deletedPeriods: DatePeriod[];
  expected: ExpectedRentRecord[];
  receipts: ReceiptRecord[];
  reductions: ReductionRecord[];
  suppressedPeriods: DatePeriod[];
  version: number;
}

export type LedgerOperation =
  | {
      allocations: AllocationRecord[];
      kind: 'replace_allocations';
      receiptId: string;
    }
  | { deletedAt: string; id: string; kind: 'delete_expected' }
  | { deletedAt: string; id: string; kind: 'delete_receipt' }
  | { id: string; kind: 'delete_reduction' }
  | { kind: 'insert_expected'; record: ExpectedRentRecord }
  | { kind: 'insert_receipt'; record: ReceiptRecord }
  | { kind: 'insert_reduction'; record: ReductionRecord }
  | { kind: 'remove_suppression'; period: DatePeriod }
  | { kind: 'update_expected'; record: ExpectedRentRecord }
  | { kind: 'update_receipt'; record: ReceiptRecord }
  | { kind: 'update_reduction'; record: ReductionRecord };

/**
 * One change to a contract's rent records. It is applied only while the ledger
 * still has the expected version and the contract is still signed, so amounts
 * checked against what was read cannot be overtaken by another change.
 */
export interface LedgerChange {
  accountId: string;
  activity: ActivityRecord;
  contractId: string;
  deletion: Deletion | null;
  expectedVersion: number;
  history: RentHistoryEntry[];
  operations: LedgerOperation[];
}

export type RentResource = 'expected' | 'receipt' | 'reduction';

export interface RentRepository {
  apply(change: LedgerChange): Promise<boolean>;

  // The contract a kept record belongs to, or null when there is none.
  contractOf(
    accountId: string,
    resource: RentResource,
    id: string,
  ): Promise<string | null>;

  history(accountId: string, contractId: string): Promise<RentHistoryEntry[]>;

  ledger(accountId: string, contractId: string): Promise<LedgerRecord>;

  ledgers(accountId: string): Promise<Map<string, LedgerRecord>>;
}
