import type {
  DepositBalanceDetails,
  RentHistoryAction,
  RentHistoryEntry,
  RentHistorySubject,
  RentLedger,
} from '@rent-hub/contracts';

import type { AreaAccess, Operation } from '../../domain/access.ts';
import type { AuthenticatedUser } from '../auth/auth-service.ts';
import type { ContractRecord } from '../contracts/ports.ts';
import type { Deletion } from '../lifecycle/lifecycle-service.ts';

import type { LedgerOperation, LedgerRecord, RentResource } from './ports.ts';

export type RentErrorReason =
  | 'allocation_too_large'
  | 'allocations_exceed_receipt'
  | 'below_settled'
  | 'changed'
  | 'contract_state'
  | 'forbidden'
  | 'has_activity'
  | 'invalid_field'
  | 'key_reused'
  | 'negative_balance'
  | 'no_schedule'
  | 'not_found'
  | 'period_deleted'
  | 'period_suppressed'
  | 'period_taken'
  | 'preview_outdated'
  | 'receipt_allocated'
  | 'reduction_too_large'
  | 'rent_change_date_taken'
  | 'rent_change_state'
  | 'schedule_too_long';

export class RentError extends Error {
  // The balances behind a refused deposit change, for the warning the landlord confirms.
  readonly balances: DepositBalanceDetails | null;

  readonly field: string | null;

  readonly reason: RentErrorReason;

  constructor(
    reason: RentErrorReason,
    field: string | null = null,
    balances: DepositBalanceDetails | null = null,
  ) {
    super(reason);

    this.balances = balances;

    this.field = field;

    this.reason = reason;
  }
}

export interface KeyedRequest {
  expiredBefore: string;
  fingerprint: string;
  key: string;
}

export interface Context {
  access: AreaAccess;
  contract: ContractRecord;
  ledger: LedgerRecord;
}

export interface Commit {
  action: string;
  deletion?: Deletion;
  history: RentHistoryEntry[];
  operations: LedgerOperation[];
  resourceId: string;
  resourceType: string;
}

export interface HistoryInput {
  action: RentHistoryAction;
  amountAfter?: number | null;
  amountBefore?: number | null;
  dateAfter?: string | null;
  dateBefore?: string | null;
  relatedId?: string | null;
  subjectId: string;
  subjectType: RentHistorySubject;
}

/**
 * What every kind of rent record needs to change a contract's ledger: reading
 * it with the caller's access, and saving one step against the version read.
 */
export interface LedgerKit {
  commit(
    user: AuthenticatedUser,
    context: Context,
    now: string,
    step: Commit,
  ): Promise<RentLedger>;

  deletion(
    user: AuthenticatedUser,
    context: Context,
    resourceType: string,
    resourceId: string,
    label: string,
  ): Deletion;

  entry(
    actor: AuthenticatedUser,
    occurredAt: string,
    input: HistoryInput,
  ): RentHistoryEntry;

  keyOperations(request: KeyedRequest | null, now: string): LedgerOperation[];

  keyed(
    context: Context,
    key: string | null,
    content: unknown,
  ): Promise<KeyedRequest | 'replayed' | null>;

  newId(): string;

  // The current moment as an ISO instant.
  now(): string;

  open(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    operation: Operation,
  ): Promise<Context>;

  // Opens the contract of a record for writing.
  openBy(
    user: AuthenticatedUser,
    accountId: string,
    resource: RentResource,
    id: string,
  ): Promise<Context>;

  toLedger(context: Context): RentLedger;
}
