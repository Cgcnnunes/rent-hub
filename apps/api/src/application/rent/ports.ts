import type {
  DatePeriod,
  DeletedRentPeriod,
  DepositMovement,
  PaymentMethod,
  RentChange,
  RentHistoryEntry,
  RentSchedule,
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

// A request that recorded money, remembered so that sending it again records nothing new.
export interface RequestKeyRecord {
  contractId: string;
  createdAt: string;
  fingerprint: string;
}

// Every rent record of one contract, read together, with the version they were read at.
export interface LedgerRecord {
  allocations: AllocationRecord[];
  deletedPeriods: DeletedRentPeriod[];
  // Kept deposit movements, oldest first.
  deposits: DepositMovement[];
  expected: ExpectedRentRecord[];
  receipts: ReceiptRecord[];
  rentChanges: RentChange[];
  reductions: ReductionRecord[];
  schedule: RentSchedule | null;
  suppressedPeriods: DatePeriod[];
  version: number;
}

export type LedgerOperation =
  | {
      allocations: AllocationRecord[];
      kind: 'replace_allocations';
      receiptId: string;
    }
  | { deletedAt: string; id: string; kind: 'delete_deposit' }
  | { deletedAt: string; id: string; kind: 'delete_expected' }
  | { deletedAt: string; id: string; kind: 'delete_receipt' }
  | { id: string; kind: 'delete_reduction' }
  | { kind: 'insert_deposit'; record: DepositMovement }
  | { kind: 'insert_expected'; record: ExpectedRentRecord }
  | { kind: 'insert_expected_many'; records: ExpectedRentRecord[] }
  | {
      createdAt: string;
      // Keys created before this moment are forgotten in the same step.
      expiredBefore: string;
      fingerprint: string;
      key: string;
      kind: 'insert_request_key';
    }
  | { kind: 'insert_receipt'; record: ReceiptRecord }
  | { kind: 'insert_reduction'; record: ReductionRecord }
  | { kind: 'insert_rent_change'; record: RentChange }
  | { kind: 'remove_suppression'; period: DatePeriod }
  | { kind: 'save_schedule'; record: RentSchedule }
  | { automatic: boolean; kind: 'set_schedule_automatic'; updatedAt: string }
  | { kind: 'update_deposit'; record: DepositMovement }
  | { kind: 'update_expected'; record: ExpectedRentRecord }
  | {
      amount: number;
      ids: string[];
      kind: 'update_expected_amounts';
      updatedAt: string;
    }
  | { kind: 'update_receipt'; record: ReceiptRecord }
  | { kind: 'update_reduction'; record: ReductionRecord }
  | { kind: 'update_rent_change'; record: RentChange };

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

export type RentResource =
  'deposit' | 'expected' | 'receipt' | 'reduction' | 'rent_change';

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

  requestKey(accountId: string, key: string): Promise<RequestKeyRecord | null>;
}
