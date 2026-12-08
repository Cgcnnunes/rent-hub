import {
  CONTRACT_CURRENCY,
  SCHEDULE_ENTRIES_MAXIMUM,
} from '@rent-hub/contracts';
import type {
  AllocationRequest,
  DatePeriod,
  ExpectedRent,
  ExpectedRentFields,
  RentAllocation,
  RentContract,
  RentGeneration,
  RentHistoryAction,
  RentHistoryEntry,
  RentHistorySubject,
  RentLedger,
  RentOverviewEntry,
  RentReceipt,
  RentReceiptFields,
  RentReductionFields,
  RentSchedule,
  RentScheduleRequest,
} from '@rent-hub/contracts';

import { allows } from '../../domain/access.ts';
import type { Area, AreaAccess, Operation } from '../../domain/access.ts';
import {
  SIGNED_STATUS,
  businessDate,
  contractStatus,
  effectiveEnd,
} from '../../domain/contracts.ts';
import {
  invalidScheduleField,
  planSchedule,
  scheduledPeriods,
} from '../../domain/rent-schedule.ts';
import type {
  PartialAmounts,
  PeriodsHeld,
  SchedulePlan,
  ScheduleTerms,
} from '../../domain/rent-schedule.ts';
import {
  remaining,
  rentStatus,
  suggestAllocations,
  sum,
  summarize,
} from '../../domain/rent.ts';
import type { RentBalance } from '../../domain/rent.ts';
import type { AccountService } from '../accounts/account-service.ts';
import {
  CONTRACT_RESOURCE,
  CREATED_ACTION,
  EXPECTED_RENT_RESOURCE,
  REDUCTION_ADDED_ACTION,
  REDUCTION_CHANGED_ACTION,
  REDUCTION_REMOVED_ACTION,
  RENT_GENERATED_ACTION,
  RENT_PERIOD_REENABLED_ACTION,
  RENT_RECEIPT_RESOURCE,
  RENT_SCHEDULE_CHANGED_ACTION,
  UPDATED_ACTION,
} from '../activity.ts';
import type { AuthenticatedUser } from '../auth/auth-service.ts';
import type { Clock, Secrets } from '../auth/ports.ts';
import type { ContractRecord, ContractRepository } from '../contracts/ports.ts';
import { newDeletion } from '../lifecycle/lifecycle-service.ts';
import type { Deletion } from '../lifecycle/lifecycle-service.ts';

import type {
  AllocationRecord,
  ExpectedRentRecord,
  LedgerOperation,
  LedgerRecord,
  ReceiptRecord,
  ReductionRecord,
  RentRepository,
  RentResource,
} from './ports.ts';

const PAYMENTS_AREA: Area = 'payments';

const PROPERTIES_AREA: Area = 'properties';

const TENANTS_AREA: Area = 'tenants';

const READ: Operation = 'read';

const WRITE: Operation = 'write';

const LABEL_SEPARATOR = ' – ';

const MILLISECONDS_PER_HOUR = 3_600_000;

// How long a request key keeps a repeated request from recording money again.
const REQUEST_KEY_RETENTION_HOURS = 24;

// Another change to the same rent records can overtake the generation for a renewal this many times.
const RENEWAL_GENERATION_ATTEMPTS = 3;

const LAST = -1;

const NO_PARTIAL_AMOUNTS: PartialAmounts = { first: null, last: null };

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
  | 'no_schedule'
  | 'not_found'
  | 'period_deleted'
  | 'period_suppressed'
  | 'period_taken'
  | 'receipt_allocated'
  | 'reduction_too_large'
  | 'schedule_too_long';

export class RentError extends Error {
  readonly field: string | null;

  readonly reason: RentErrorReason;

  constructor(reason: RentErrorReason, field: string | null = null) {
    super(reason);

    this.field = field;

    this.reason = reason;
  }
}

export interface RentDependencies {
  accounts: AccountService;
  clock: Clock;
  contracts: ContractRepository;
  repository: RentRepository;
  secrets: Secrets;
}

export interface SuggestionQuery {
  amount: number | null;
  receiptId: string | null;
}

export interface RentService {
  addReduction(
    user: AuthenticatedUser,
    accountId: string,
    expectedRentId: string,
    fields: RentReductionFields,
    requestKey: string | null,
  ): Promise<RentLedger>;

  createExpected(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    fields: ExpectedRentFields,
  ): Promise<RentLedger>;

  createReceipt(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    fields: RentReceiptFields,
    allocations: AllocationRequest[],
    requestKey: string | null,
  ): Promise<RentLedger>;

  // Creates the missing expected rent of the schedule and remembers the schedule.
  generate(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    request: RentScheduleRequest,
  ): Promise<GenerationResult>;

  // Generates the entries of a renewal that was just confirmed, when the schedule asks for it.
  generateForRenewal(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
  ): Promise<void>;

  get(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
  ): Promise<RentLedger>;

  history(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
  ): Promise<RentHistoryEntry[]>;

  overview(
    user: AuthenticatedUser,
    accountId: string,
  ): Promise<RentOverviewEntry[]>;

  // What generation would create and skip, without changing anything.
  previewGeneration(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    request: RentScheduleRequest,
  ): Promise<RentGeneration>;

  reenablePeriod(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    period: DatePeriod,
  ): Promise<RentLedger>;

  removeExpected(
    user: AuthenticatedUser,
    accountId: string,
    expectedRentId: string,
  ): Promise<void>;

  removeReceipt(
    user: AuthenticatedUser,
    accountId: string,
    receiptId: string,
  ): Promise<void>;

  removeReduction(
    user: AuthenticatedUser,
    accountId: string,
    reductionId: string,
  ): Promise<RentLedger>;

  setScheduleAutomatic(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    automatic: boolean,
  ): Promise<RentLedger>;

  suggest(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    query: SuggestionQuery,
  ): Promise<AllocationRequest[]>;

  updateExpected(
    user: AuthenticatedUser,
    accountId: string,
    expectedRentId: string,
    changes: Partial<ExpectedRentFields>,
  ): Promise<RentLedger>;

  updateReceipt(
    user: AuthenticatedUser,
    accountId: string,
    receiptId: string,
    changes: Partial<RentReceiptFields>,
    allocations: AllocationRequest[] | null,
  ): Promise<RentLedger>;

  updateReduction(
    user: AuthenticatedUser,
    accountId: string,
    reductionId: string,
    changes: Partial<RentReductionFields>,
  ): Promise<RentLedger>;
}

export interface GenerationResult {
  generation: RentGeneration;
  ledger: RentLedger;
}

interface KeyedRequest {
  expiredBefore: string;
  fingerprint: string;
  key: string;
}

interface Context {
  access: AreaAccess;
  contract: ContractRecord;
  ledger: LedgerRecord;
}

interface Commit {
  action: string;
  deletion?: Deletion;
  history: RentHistoryEntry[];
  operations: LedgerOperation[];
  resourceId: string;
  resourceType: string;
}

interface HistoryInput {
  action: RentHistoryAction;
  amountAfter?: number | null;
  amountBefore?: number | null;
  dateAfter?: string | null;
  dateBefore?: string | null;
  relatedId?: string | null;
  subjectId: string;
  subjectType: RentHistorySubject;
}

function isSamePeriod(first: DatePeriod, second: DatePeriod): boolean {
  return (
    first.startDate === second.startDate && first.endDate === second.endDate
  );
}

function allocatedTo(ledger: LedgerRecord, expectedRentId: string): number {
  return sum(
    ledger.allocations
      .filter((allocation) => allocation.expectedRentId === expectedRentId)
      .map((allocation) => allocation.amount),
  );
}

function reducedOn(ledger: LedgerRecord, expectedRentId: string): number {
  return sum(
    ledger.reductions
      .filter((reduction) => reduction.expectedRentId === expectedRentId)
      .map((reduction) => reduction.amount),
  );
}

function toBalance(
  ledger: LedgerRecord,
  entry: ExpectedRentRecord,
): RentBalance {
  return {
    allocatedAmount: allocatedTo(ledger, entry.id),
    amount: entry.amount,
    dueDate: entry.dueDate,
    id: entry.id,
    reducedAmount: reducedOn(ledger, entry.id),
  };
}

function toAllocation(allocation: AllocationRecord): RentAllocation {
  return {
    amount: allocation.amount,
    expectedRentId: allocation.expectedRentId,
    receiptId: allocation.receiptId,
  };
}

function toExpected(
  ledger: LedgerRecord,
  entry: ExpectedRentRecord,
  today: string,
): ExpectedRent {
  const balance = toBalance(ledger, entry);

  return {
    allocatedAmount: balance.allocatedAmount,
    allocations: ledger.allocations
      .filter((allocation) => allocation.expectedRentId === entry.id)
      .map(toAllocation),
    amount: entry.amount,
    createdAt: entry.createdAt,
    dueDate: entry.dueDate,
    id: entry.id,
    note: entry.note,
    periodEnd: entry.endDate,
    periodStart: entry.startDate,
    reducedAmount: balance.reducedAmount,
    reductions: ledger.reductions
      .filter((reduction) => reduction.expectedRentId === entry.id)
      .map((reduction) => ({
        amount: reduction.amount,
        createdAt: reduction.createdAt,
        explanation: reduction.explanation,
        id: reduction.id,
        updatedAt: reduction.updatedAt,
      })),
    remainingAmount: remaining(balance),
    status: rentStatus(balance, today),
    updatedAt: entry.updatedAt,
  };
}

function toReceipt(ledger: LedgerRecord, receipt: ReceiptRecord): RentReceipt {
  const allocations = ledger.allocations.filter(
    (allocation) => allocation.receiptId === receipt.id,
  );

  const allocatedAmount = sum(
    allocations.map((allocation) => allocation.amount),
  );

  return {
    allocatedAmount,
    allocations: allocations.map(toAllocation),
    amount: receipt.amount,
    createdAt: receipt.createdAt,
    id: receipt.id,
    method: receipt.method,
    note: receipt.note,
    receivedDate: receipt.receivedDate,
    unallocatedAmount: receipt.amount - allocatedAmount,
    updatedAt: receipt.updatedAt,
  };
}

// Names follow the caller's access to properties and tenants, as they do on a contract.
function toRentContract(
  record: ContractRecord,
  access: AreaAccess,
  today: string,
): RentContract {
  const showsProperty = allows(access[PROPERTIES_AREA], READ);

  const showsTenants = allows(access[TENANTS_AREA], READ);

  return {
    endDate: record.currentEndDate,
    id: record.id,
    property: {
      id: record.propertyId,
      name: showsProperty ? record.propertyName : null,
    },
    rentAmount: record.rentAmount,
    rentFrequency: record.rentFrequency,
    room:
      record.roomId === null
        ? null
        : { id: record.roomId, name: showsProperty ? record.roomName : null },
    signers: record.signers.map((signer) => ({
      id: signer.tenantId,
      name: showsTenants ? signer.name : null,
    })),
    startDate: record.startDate,
    status: contractStatus(record, today),
  };
}

function summaryOf(ledger: LedgerRecord, today: string): RentLedger['summary'] {
  return summarize(
    ledger.expected.map((entry) => toBalance(ledger, entry)),
    ledger.receipts.map((receipt) => receipt.amount),
    today,
  );
}

function toLedger(context: Context, today: string): RentLedger {
  const { access, contract, ledger } = context;

  return {
    contract: toRentContract(contract, access, today),
    currency: CONTRACT_CURRENCY,
    deletedPeriods: ledger.deletedPeriods,
    expectedRents: ledger.expected.map((entry) =>
      toExpected(ledger, entry, today),
    ),
    receipts: ledger.receipts.map((receipt) => toReceipt(ledger, receipt)),
    schedule: ledger.schedule,
    summary: summaryOf(ledger, today),
    suppressedPeriods: ledger.suppressedPeriods,
  };
}

function heldBy(ledger: LedgerRecord): PeriodsHeld {
  return {
    deleted: ledger.deletedPeriods,
    kept: ledger.expected.map((entry) => ({
      endDate: entry.endDate,
      expectedRentId: entry.id,
      startDate: entry.startDate,
    })),
    suppressed: ledger.suppressedPeriods.map((period) => ({
      ...period,
      expectedRentId: null,
    })),
  };
}

// Rent is scheduled for the days the contract really runs: to its early end when it has one.
function rentDays(contract: ContractRecord): DatePeriod {
  return { endDate: effectiveEnd(contract), startDate: contract.startDate };
}

function toGeneration(plan: SchedulePlan): RentGeneration {
  return {
    entries: plan.entries.map((period) => ({
      amount: period.amount,
      dueDate: period.dueDate,
      isPartial: period.isPartial,
      periodEnd: period.endDate,
      periodStart: period.startDate,
    })),
    skipped: plan.skipped.map((period) => ({
      expectedRentId: period.expectedRentId,
      periodEnd: period.endDate,
      periodStart: period.startDate,
      reason: period.reason,
    })),
  };
}

export function createRentService(dependencies: RentDependencies): RentService {
  const { accounts, clock, contracts, repository, secrets } = dependencies;

  function today(): string {
    return businessDate(clock.now());
  }

  async function open(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    operation: Operation,
  ): Promise<Context> {
    const { access } = await accounts.getAccess(user, accountId);

    if (!allows(access[PAYMENTS_AREA], operation)) {
      throw new RentError('forbidden');
    }

    const contract = await contracts.find(accountId, contractId);

    if (!contract) throw new RentError('not_found');

    // Rent is recorded only against a signed contract, including one that has ended.
    if (operation === WRITE && contract.status !== SIGNED_STATUS) {
      throw new RentError('contract_state');
    }

    return {
      access,
      contract,
      ledger: await repository.ledger(accountId, contractId),
    };
  }

  // Finds the contract of a record before the caller's access is known, so both failures look alike.
  async function openBy(
    user: AuthenticatedUser,
    accountId: string,
    resource: RentResource,
    id: string,
  ): Promise<Context> {
    const { access } = await accounts.getAccess(user, accountId);

    if (!allows(access[PAYMENTS_AREA], WRITE)) throw new RentError('forbidden');

    const contractId = await repository.contractOf(accountId, resource, id);

    if (contractId === null) throw new RentError('not_found');

    return open(user, accountId, contractId, WRITE);
  }

  function entry(
    actor: AuthenticatedUser,
    occurredAt: string,
    input: HistoryInput,
  ): RentHistoryEntry {
    return {
      action: input.action,
      actorUserId: actor.userId,
      amountAfter: input.amountAfter ?? null,
      amountBefore: input.amountBefore ?? null,
      dateAfter: input.dateAfter ?? null,
      dateBefore: input.dateBefore ?? null,
      id: secrets.createId(),
      occurredAt,
      relatedId: input.relatedId ?? null,
      subjectId: input.subjectId,
      subjectType: input.subjectType,
    };
  }

  function apply(
    user: AuthenticatedUser,
    contract: ContractRecord,
    ledger: LedgerRecord,
    now: string,
    step: Commit,
  ): Promise<boolean> {
    return repository.apply({
      accountId: contract.accountId,
      activity: {
        accountId: contract.accountId,
        action: step.action,
        actorUserId: user.userId,
        area: PAYMENTS_AREA,
        associatedArea: null,
        id: secrets.createId(),
        occurredAt: now,
        resourceId: step.resourceId,
        resourceType: step.resourceType,
      },
      contractId: contract.id,
      deletion: step.deletion ?? null,
      expectedVersion: ledger.version,
      history: step.history,
      operations: step.operations,
    });
  }

  async function commit(
    user: AuthenticatedUser,
    context: Context,
    now: string,
    step: Commit,
  ): Promise<RentLedger> {
    const { contract, ledger } = context;

    const applied = await apply(user, contract, ledger, now, step);

    if (!applied) {
      const current = await contracts.find(contract.accountId, contract.id);

      if (!current) throw new RentError('not_found');

      if (current.status !== SIGNED_STATUS) {
        throw new RentError('contract_state');
      }

      throw new RentError('changed');
    }

    return toLedger(
      {
        ...context,
        ledger: await repository.ledger(contract.accountId, contract.id),
      },
      today(),
    );
  }

  /**
   * Looks up the key a request came with. A request already recorded under the
   * key is 'replayed' and must record nothing; the same key with another
   * request is refused.
   */
  async function keyed(
    context: Context,
    key: string | null,
    content: unknown,
  ): Promise<KeyedRequest | 'replayed' | null> {
    if (key === null) return null;

    const { contract } = context;

    const expiredBefore = new Date(
      clock.now().getTime() -
        REQUEST_KEY_RETENTION_HOURS * MILLISECONDS_PER_HOUR,
    ).toISOString();

    const fingerprint = await secrets.hashToken(JSON.stringify(content));

    const known = await repository.requestKey(contract.accountId, key);

    if (known && known.createdAt >= expiredBefore) {
      if (
        known.contractId !== contract.id ||
        known.fingerprint !== fingerprint
      ) {
        throw new RentError('key_reused');
      }

      return 'replayed';
    }

    return { expiredBefore, fingerprint, key };
  }

  function keyOperations(
    request: KeyedRequest | null,
    now: string,
  ): LedgerOperation[] {
    return request === null
      ? []
      : [
          {
            createdAt: now,
            expiredBefore: request.expiredBefore,
            fingerprint: request.fingerprint,
            key: request.key,
            kind: 'insert_request_key',
          },
        ];
  }

  function plan(
    context: Context,
    terms: ScheduleTerms,
    partial: PartialAmounts,
  ): SchedulePlan {
    const field = invalidScheduleField(terms);

    if (field !== null) throw new RentError('invalid_field', field);

    const periods = scheduledPeriods(
      terms,
      rentDays(context.contract),
      partial,
      SCHEDULE_ENTRIES_MAXIMUM,
    );

    if (periods === null) throw new RentError('schedule_too_long');

    // A separately agreed amount belongs to a partial period; a full one has the ongoing rent.
    if (partial.first !== null && periods.at(0)?.isPartial !== true) {
      throw new RentError('invalid_field', 'firstPeriodAmount');
    }

    if (partial.last !== null && periods.at(LAST)?.isPartial !== true) {
      throw new RentError('invalid_field', 'lastPeriodAmount');
    }

    return planSchedule(periods, heldBy(context.ledger));
  }

  function generation(
    user: AuthenticatedUser,
    contractId: string,
    now: string,
    planned: SchedulePlan,
    schedule: RentSchedule | null,
  ): Commit {
    const records: ExpectedRentRecord[] = planned.entries.map((period) => ({
      amount: period.amount,
      createdAt: now,
      dueDate: period.dueDate,
      endDate: period.endDate,
      id: secrets.createId(),
      note: null,
      startDate: period.startDate,
      updatedAt: now,
    }));

    return {
      action: RENT_GENERATED_ACTION,
      history: records.map((record) =>
        entry(user, now, {
          action: 'added',
          amountAfter: record.amount,
          dateAfter: record.dueDate,
          subjectId: record.id,
          subjectType: 'expected_rent',
        }),
      ),
      operations: [
        ...(records.length > 0
          ? [{ kind: 'insert_expected_many' as const, records }]
          : []),
        ...(schedule === null
          ? []
          : [{ kind: 'save_schedule' as const, record: schedule }]),
      ],
      resourceId: contractId,
      resourceType: CONTRACT_RESOURCE,
    };
  }

  function partialAmounts(request: RentScheduleRequest): PartialAmounts {
    return { first: request.firstPeriodAmount, last: request.lastPeriodAmount };
  }

  function requirePeriod(
    context: Context,
    period: DatePeriod,
    ownId: string | null,
  ): void {
    const { contract, ledger } = context;

    if (period.endDate < period.startDate) {
      throw new RentError('invalid_field', 'periodEnd');
    }

    // A period may reach outside the contract, as a first or last partial period does, but must touch it.
    if (
      period.endDate < contract.startDate ||
      period.startDate > contract.currentEndDate
    ) {
      throw new RentError('invalid_field', 'periodStart');
    }

    const isTaken = ledger.expected.some(
      (other) => other.id !== ownId && isSamePeriod(other, period),
    );

    if (isTaken) throw new RentError('period_taken');

    if (ledger.deletedPeriods.some((other) => isSamePeriod(other, period))) {
      throw new RentError('period_deleted');
    }

    if (ledger.suppressedPeriods.some((other) => isSamePeriod(other, period))) {
      throw new RentError('period_suppressed');
    }
  }

  function expectedIn(context: Context, id: string): ExpectedRentRecord {
    const found = context.ledger.expected.find(
      (candidate) => candidate.id === id,
    );

    if (!found) throw new RentError('not_found');

    return found;
  }

  function receiptIn(context: Context, id: string): ReceiptRecord {
    const found = context.ledger.receipts.find(
      (candidate) => candidate.id === id,
    );

    if (!found) throw new RentError('not_found');

    return found;
  }

  function reductionIn(context: Context, id: string): ReductionRecord {
    const found = context.ledger.reductions.find(
      (candidate) => candidate.id === id,
    );

    if (!found) throw new RentError('not_found');

    return found;
  }

  // Checks the allocations a receipt asks for against what each rent still owes.
  function requireAllocations(
    context: Context,
    receiptId: string,
    receiptAmount: number,
    requested: AllocationRequest[],
  ): AllocationRecord[] {
    const { ledger } = context;

    const ids = requested.map((allocation) => allocation.expectedRentId);

    if (new Set(ids).size !== ids.length) {
      throw new RentError('invalid_field', 'allocations');
    }

    for (const allocation of requested) {
      const target = ledger.expected.find(
        (candidate) => candidate.id === allocation.expectedRentId,
      );

      if (!target) throw new RentError('invalid_field', 'allocations');

      const own = ledger.allocations.find(
        (other) =>
          other.receiptId === receiptId &&
          other.expectedRentId === allocation.expectedRentId,
      );

      const available =
        remaining(toBalance(ledger, target)) + (own?.amount ?? 0);

      if (allocation.amount > available) {
        throw new RentError('allocation_too_large');
      }
    }

    if (sum(requested.map((allocation) => allocation.amount)) > receiptAmount) {
      throw new RentError('allocations_exceed_receipt');
    }

    return requested.map((allocation) => ({
      amount: allocation.amount,
      expectedRentId: allocation.expectedRentId,
      receiptId,
    }));
  }

  function allocationHistory(
    user: AuthenticatedUser,
    now: string,
    receiptId: string,
    before: AllocationRecord[],
    after: AllocationRecord[],
  ): RentHistoryEntry[] {
    const ids = new Set(
      [...before, ...after].map((allocation) => allocation.expectedRentId),
    );

    return [...ids].flatMap((expectedRentId) => {
      const previous = before.find(
        (allocation) => allocation.expectedRentId === expectedRentId,
      );

      const next = after.find(
        (allocation) => allocation.expectedRentId === expectedRentId,
      );

      if (previous?.amount === next?.amount) return [];

      return [
        entry(user, now, {
          action: !previous ? 'added' : !next ? 'removed' : 'changed',
          amountAfter: next?.amount,
          amountBefore: previous?.amount,
          relatedId: expectedRentId,
          subjectId: receiptId,
          subjectType: 'rent_allocation',
        }),
      ];
    });
  }

  function deletion(
    user: AuthenticatedUser,
    context: Context,
    resourceType: string,
    resourceId: string,
    label: string,
  ): Deletion {
    return newDeletion(
      {
        accountId: context.contract.accountId,
        area: PAYMENTS_AREA,
        associatedArea: null,
        label,
        parent: null,
        resourceId,
        resourceType,
      },
      user.userId,
      secrets.createId(),
      clock.now(),
    );
  }

  return {
    async addReduction(user, accountId, expectedRentId, fields, requestKey) {
      const context = await openBy(user, accountId, 'expected', expectedRentId);

      const target = expectedIn(context, expectedRentId);

      const request = await keyed(context, requestKey, [
        'reduction',
        expectedRentId,
        fields.amount,
        fields.explanation,
      ]);

      if (request === 'replayed') return toLedger(context, today());

      if (fields.amount > remaining(toBalance(context.ledger, target))) {
        throw new RentError('reduction_too_large');
      }

      const now = clock.now().toISOString();

      const record: ReductionRecord = {
        amount: fields.amount,
        createdAt: now,
        expectedRentId,
        explanation: fields.explanation,
        id: secrets.createId(),
        updatedAt: now,
      };

      return commit(user, context, now, {
        action: REDUCTION_ADDED_ACTION,
        history: [
          entry(user, now, {
            action: 'added',
            amountAfter: record.amount,
            relatedId: expectedRentId,
            subjectId: record.id,
            subjectType: 'rent_reduction',
          }),
        ],
        operations: [
          { kind: 'insert_reduction', record },
          ...keyOperations(request, now),
        ],
        resourceId: expectedRentId,
        resourceType: EXPECTED_RENT_RESOURCE,
      });
    },

    async createExpected(user, accountId, contractId, fields) {
      const context = await open(user, accountId, contractId, WRITE);

      const period = {
        endDate: fields.periodEnd,
        startDate: fields.periodStart,
      };

      requirePeriod(context, period, null);

      const now = clock.now().toISOString();

      const record: ExpectedRentRecord = {
        ...period,
        amount: fields.amount,
        createdAt: now,
        dueDate: fields.dueDate,
        id: secrets.createId(),
        note: fields.note,
        updatedAt: now,
      };

      return commit(user, context, now, {
        action: CREATED_ACTION,
        history: [
          entry(user, now, {
            action: 'added',
            amountAfter: record.amount,
            dateAfter: record.dueDate,
            subjectId: record.id,
            subjectType: 'expected_rent',
          }),
        ],
        operations: [{ kind: 'insert_expected', record }],
        resourceId: record.id,
        resourceType: EXPECTED_RENT_RESOURCE,
      });
    },

    async createReceipt(
      user,
      accountId,
      contractId,
      fields,
      allocations,
      requestKey,
    ) {
      const context = await open(user, accountId, contractId, WRITE);

      const request = await keyed(context, requestKey, [
        'receipt',
        fields.amount,
        fields.method,
        fields.note,
        fields.receivedDate,
        allocations.map((allocation) => [
          allocation.expectedRentId,
          allocation.amount,
        ]),
      ]);

      if (request === 'replayed') return toLedger(context, today());

      const now = clock.now().toISOString();

      const record: ReceiptRecord = {
        amount: fields.amount,
        createdAt: now,
        id: secrets.createId(),
        method: fields.method,
        note: fields.note,
        receivedDate: fields.receivedDate,
        updatedAt: now,
      };

      const records = requireAllocations(
        context,
        record.id,
        record.amount,
        allocations,
      );

      return commit(user, context, now, {
        action: CREATED_ACTION,
        history: [
          entry(user, now, {
            action: 'added',
            amountAfter: record.amount,
            dateAfter: record.receivedDate,
            subjectId: record.id,
            subjectType: 'rent_receipt',
          }),
          ...allocationHistory(user, now, record.id, [], records),
        ],
        operations: [
          { kind: 'insert_receipt', record },
          ...(records.length > 0
            ? [
                {
                  allocations: records,
                  kind: 'replace_allocations' as const,
                  receiptId: record.id,
                },
              ]
            : []),
          ...keyOperations(request, now),
        ],
        resourceId: record.id,
        resourceType: RENT_RECEIPT_RESOURCE,
      });
    },

    async generate(user, accountId, contractId, request) {
      const context = await open(user, accountId, contractId, WRITE);

      const planned = plan(context, request, partialAmounts(request));

      const now = clock.now().toISOString();

      const schedule: RentSchedule = {
        amount: request.amount,
        automatic: request.automatic,
        dueDay: request.dueDay,
        dueMonth: request.dueMonth,
        dueWeekday: request.dueWeekday,
        frequency: request.frequency,
        updatedAt: now,
      };

      return {
        generation: toGeneration(planned),
        ledger: await commit(
          user,
          context,
          now,
          generation(user, contractId, now, planned, schedule),
        ),
      };
    },

    async generateForRenewal(user, accountId, contractId) {
      for (
        let attempt = 0;
        attempt < RENEWAL_GENERATION_ATTEMPTS;
        attempt += 1
      ) {
        const contract = await contracts.find(accountId, contractId);

        if (!contract || contract.status !== SIGNED_STATUS) return;

        const ledger = await repository.ledger(accountId, contractId);

        const { schedule } = ledger;

        if (!schedule?.automatic) return;

        const periods = scheduledPeriods(
          schedule,
          rentDays(contract),
          NO_PARTIAL_AMOUNTS,
          SCHEDULE_ENTRIES_MAXIMUM,
        );

        if (periods === null) return;

        const planned = planSchedule(periods, heldBy(ledger));

        if (planned.entries.length === 0) return;

        const now = clock.now().toISOString();

        const step = generation(user, contractId, now, planned, null);

        if (await apply(user, contract, ledger, now, step)) return;
      }
    },

    async get(user, accountId, contractId) {
      return toLedger(await open(user, accountId, contractId, READ), today());
    },

    async history(user, accountId, contractId) {
      await open(user, accountId, contractId, READ);

      return repository.history(accountId, contractId);
    },

    async overview(user, accountId) {
      const { access } = await accounts.getAccess(user, accountId);

      if (!allows(access[PAYMENTS_AREA], READ))
        throw new RentError('forbidden');

      const [records, ledgers] = await Promise.all([
        contracts.list(accountId, null),
        repository.ledgers(accountId),
      ]);

      const day = today();

      return records
        .filter((record) => record.status === SIGNED_STATUS)
        .map((record) => {
          const ledger = ledgers.get(record.id);

          return {
            contract: toRentContract(record, access, day),
            summary: ledger ? summaryOf(ledger, day) : summarize([], [], day),
          };
        });
    },

    async previewGeneration(user, accountId, contractId, request) {
      const context = await open(user, accountId, contractId, WRITE);

      return toGeneration(plan(context, request, partialAmounts(request)));
    },

    async reenablePeriod(user, accountId, contractId, period) {
      const context = await open(user, accountId, contractId, WRITE);

      const isSuppressed = context.ledger.suppressedPeriods.some((other) =>
        isSamePeriod(other, period),
      );

      if (!isSuppressed) throw new RentError('not_found');

      return commit(user, context, clock.now().toISOString(), {
        action: RENT_PERIOD_REENABLED_ACTION,
        history: [],
        operations: [{ kind: 'remove_suppression', period }],
        resourceId: contractId,
        resourceType: CONTRACT_RESOURCE,
      });
    },

    async removeExpected(user, accountId, expectedRentId) {
      const context = await openBy(user, accountId, 'expected', expectedRentId);

      const target = expectedIn(context, expectedRentId);

      const balance = toBalance(context.ledger, target);

      // Allocations and reductions are removed one by one first, so each effect is seen.
      if (balance.allocatedAmount > 0 || balance.reducedAmount > 0) {
        throw new RentError('has_activity');
      }

      const removal = deletion(
        user,
        context,
        EXPECTED_RENT_RESOURCE,
        expectedRentId,
        `${target.startDate}${LABEL_SEPARATOR}${target.endDate}`,
      );

      await commit(user, context, removal.item.deletedAt, {
        action: removal.activity.action,
        deletion: removal,
        history: [],
        operations: [
          {
            deletedAt: removal.item.deletedAt,
            id: expectedRentId,
            kind: 'delete_expected',
          },
        ],
        resourceId: expectedRentId,
        resourceType: EXPECTED_RENT_RESOURCE,
      });
    },

    async removeReceipt(user, accountId, receiptId) {
      const context = await openBy(user, accountId, 'receipt', receiptId);

      const target = receiptIn(context, receiptId);

      const isAllocated = context.ledger.allocations.some(
        (allocation) => allocation.receiptId === receiptId,
      );

      if (isAllocated) throw new RentError('receipt_allocated');

      const removal = deletion(
        user,
        context,
        RENT_RECEIPT_RESOURCE,
        receiptId,
        target.receivedDate,
      );

      await commit(user, context, removal.item.deletedAt, {
        action: removal.activity.action,
        deletion: removal,
        history: [],
        operations: [
          {
            deletedAt: removal.item.deletedAt,
            id: receiptId,
            kind: 'delete_receipt',
          },
        ],
        resourceId: receiptId,
        resourceType: RENT_RECEIPT_RESOURCE,
      });
    },

    async removeReduction(user, accountId, reductionId) {
      const context = await openBy(user, accountId, 'reduction', reductionId);

      const target = reductionIn(context, reductionId);

      const now = clock.now().toISOString();

      return commit(user, context, now, {
        action: REDUCTION_REMOVED_ACTION,
        history: [
          entry(user, now, {
            action: 'removed',
            amountBefore: target.amount,
            relatedId: target.expectedRentId,
            subjectId: target.id,
            subjectType: 'rent_reduction',
          }),
        ],
        operations: [{ id: reductionId, kind: 'delete_reduction' }],
        resourceId: target.expectedRentId,
        resourceType: EXPECTED_RENT_RESOURCE,
      });
    },

    async setScheduleAutomatic(user, accountId, contractId, automatic) {
      const context = await open(user, accountId, contractId, WRITE);

      if (context.ledger.schedule === null) throw new RentError('no_schedule');

      const now = clock.now().toISOString();

      return commit(user, context, now, {
        action: RENT_SCHEDULE_CHANGED_ACTION,
        history: [],
        operations: [
          { automatic, kind: 'set_schedule_automatic', updatedAt: now },
        ],
        resourceId: contractId,
        resourceType: CONTRACT_RESOURCE,
      });
    },

    async suggest(user, accountId, contractId, query) {
      const context = await open(user, accountId, contractId, READ);

      const { ledger } = context;

      const receipt =
        query.receiptId === null ? null : receiptIn(context, query.receiptId);

      // A receipt being changed starts over: its own allocations are set aside first.
      const others: LedgerRecord = {
        ...ledger,
        allocations: ledger.allocations.filter(
          (allocation) => allocation.receiptId !== receipt?.id,
        ),
      };

      return suggestAllocations(
        others.expected.map((candidate) => toBalance(others, candidate)),
        query.amount ?? receipt?.amount ?? 0,
      );
    },

    async updateExpected(user, accountId, expectedRentId, changes) {
      const context = await openBy(user, accountId, 'expected', expectedRentId);

      const current = expectedIn(context, expectedRentId);

      const now = clock.now().toISOString();

      const record: ExpectedRentRecord = {
        ...current,
        amount: changes.amount ?? current.amount,
        dueDate: changes.dueDate ?? current.dueDate,
        endDate: changes.periodEnd ?? current.endDate,
        note: changes.note === undefined ? current.note : changes.note,
        startDate: changes.periodStart ?? current.startDate,
        updatedAt: now,
      };

      if (!isSamePeriod(current, record)) {
        requirePeriod(context, record, current.id);
      }

      const balance = toBalance(context.ledger, current);

      // The amount cannot fall below what receipts and reductions already settle.
      if (record.amount < balance.allocatedAmount + balance.reducedAmount) {
        throw new RentError('below_settled');
      }

      const isCorrected =
        record.amount !== current.amount || record.dueDate !== current.dueDate;

      return commit(user, context, now, {
        action: UPDATED_ACTION,
        history: isCorrected
          ? [
              entry(user, now, {
                action: 'changed',
                amountAfter: record.amount,
                amountBefore: current.amount,
                dateAfter: record.dueDate,
                dateBefore: current.dueDate,
                subjectId: record.id,
                subjectType: 'expected_rent',
              }),
            ]
          : [],
        operations: [{ kind: 'update_expected', record }],
        resourceId: record.id,
        resourceType: EXPECTED_RENT_RESOURCE,
      });
    },

    async updateReceipt(user, accountId, receiptId, changes, allocations) {
      const context = await openBy(user, accountId, 'receipt', receiptId);

      const current = receiptIn(context, receiptId);

      const now = clock.now().toISOString();

      const record: ReceiptRecord = {
        ...current,
        amount: changes.amount ?? current.amount,
        method: changes.method === undefined ? current.method : changes.method,
        note: changes.note === undefined ? current.note : changes.note,
        receivedDate: changes.receivedDate ?? current.receivedDate,
        updatedAt: now,
      };

      const before = context.ledger.allocations.filter(
        (allocation) => allocation.receiptId === receiptId,
      );

      const after =
        allocations === null
          ? before
          : requireAllocations(context, receiptId, record.amount, allocations);

      // A smaller amount never moves allocations by itself: the landlord sends the reviewed list.
      if (sum(after.map((allocation) => allocation.amount)) > record.amount) {
        throw new RentError('allocations_exceed_receipt');
      }

      const isCorrected =
        record.amount !== current.amount ||
        record.receivedDate !== current.receivedDate;

      return commit(user, context, now, {
        action: UPDATED_ACTION,
        history: [
          ...(isCorrected
            ? [
                entry(user, now, {
                  action: 'changed',
                  amountAfter: record.amount,
                  amountBefore: current.amount,
                  dateAfter: record.receivedDate,
                  dateBefore: current.receivedDate,
                  subjectId: record.id,
                  subjectType: 'rent_receipt',
                }),
              ]
            : []),
          ...allocationHistory(user, now, receiptId, before, after),
        ],
        operations: [
          { kind: 'update_receipt', record },
          ...(allocations === null
            ? []
            : [
                {
                  allocations: after,
                  kind: 'replace_allocations' as const,
                  receiptId,
                },
              ]),
        ],
        resourceId: record.id,
        resourceType: RENT_RECEIPT_RESOURCE,
      });
    },

    async updateReduction(user, accountId, reductionId, changes) {
      const context = await openBy(user, accountId, 'reduction', reductionId);

      const current = reductionIn(context, reductionId);

      const target = expectedIn(context, current.expectedRentId);

      const now = clock.now().toISOString();

      const record: ReductionRecord = {
        ...current,
        amount: changes.amount ?? current.amount,
        explanation: changes.explanation ?? current.explanation,
        updatedAt: now,
      };

      const available =
        remaining(toBalance(context.ledger, target)) + current.amount;

      if (record.amount > available) throw new RentError('reduction_too_large');

      return commit(user, context, now, {
        action: REDUCTION_CHANGED_ACTION,
        history:
          record.amount === current.amount
            ? []
            : [
                entry(user, now, {
                  action: 'changed',
                  amountAfter: record.amount,
                  amountBefore: current.amount,
                  relatedId: target.id,
                  subjectId: record.id,
                  subjectType: 'rent_reduction',
                }),
              ],
        operations: [{ kind: 'update_reduction', record }],
        resourceId: target.id,
        resourceType: EXPECTED_RENT_RESOURCE,
      });
    },
  };
}
