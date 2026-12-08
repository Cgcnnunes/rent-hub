import {
  CONTRACT_CURRENCY,
  CONTRACT_STATUSES,
  DEPOSIT_MOVEMENT_KINDS,
  PAYMENT_METHODS,
  RENT_CHANGE_SKIP_REASONS,
  RENT_CHANGE_STATUSES,
  RENT_FREQUENCIES,
  RENT_HISTORY_ACTIONS,
  RENT_HISTORY_SUBJECTS,
  RENT_SKIP_REASONS,
  RENT_STATUSES,
} from '@rent-hub/contracts';
import type {
  AllocationRequest,
  DatePeriod,
  DeletedRentPeriod,
  DepositLedger,
  DepositMovement,
  DepositMovementFields,
  ExpectedRent,
  ExpectedRentFields,
  ExpectedRentRequest,
  RentAllocation,
  RentChange,
  RentChangeFields,
  RentChangePreview,
  RentChangeSkip,
  RentChangeUpdate,
  RentContract,
  RentGeneration,
  RentHistoryEntry,
  RentLedger,
  RentOverviewEntry,
  RentReceipt,
  RentReceiptFields,
  RentReceiptRequest,
  RentReduction,
  RentReductionFields,
  RentReductionRequest,
  RentSchedule,
  RentScheduleRequest,
  RentSummary,
  ScheduledRent,
  SkippedRentPeriod,
} from '@rent-hub/contracts';

import { apiRequest, dataOf, isObject, parseNothing } from './api';
import type { ApiResult } from './api';
import {
  allOf,
  frequencyOf,
  isOptionalNumber,
  isOptionalText,
  oneOf,
  partyOf,
  periodOf,
} from './contracts-api';

const GET_METHOD = 'GET';

const POST_METHOD = 'POST';

const PATCH_METHOD = 'PATCH';

const DELETE_METHOD = 'DELETE';

export const ALLOCATION_TOO_LARGE_CODE = 'ALLOCATION_TOO_LARGE';

export const ALLOCATIONS_EXCEED_RECEIPT_CODE = 'ALLOCATIONS_EXCEED_RECEIPT';

export const AMOUNT_BELOW_SETTLED_CODE = 'AMOUNT_BELOW_SETTLED';

export const CONTRACT_NOT_SIGNED_CODE = 'CONTRACT_NOT_SIGNED';

export const DEPOSIT_BALANCE_NEGATIVE_CODE = 'DEPOSIT_BALANCE_NEGATIVE';

export const IDEMPOTENCY_KEY_REUSED_CODE = 'IDEMPOTENCY_KEY_REUSED';

export const RECEIPT_ALLOCATED_CODE = 'RECEIPT_ALLOCATED';

export const REDUCTION_TOO_LARGE_CODE = 'REDUCTION_TOO_LARGE';

export const RENT_CHANGE_DATE_TAKEN_CODE = 'RENT_CHANGE_DATE_TAKEN';

export const RENT_CHANGE_NOT_PROPOSED_CODE = 'RENT_CHANGE_NOT_PROPOSED';

export const RENT_CHANGE_PREVIEW_OUTDATED_CODE = 'RENT_CHANGE_PREVIEW_OUTDATED';

export const RENT_CHANGED_CODE = 'RENT_CHANGED';

export const RENT_HAS_ACTIVITY_CODE = 'RENT_HAS_ACTIVITY';

export const RENT_PERIOD_DELETED_CODE = 'RENT_PERIOD_DELETED';

export const RENT_PERIOD_SUPPRESSED_CODE = 'RENT_PERIOD_SUPPRESSED';

export const RENT_PERIOD_TAKEN_CODE = 'RENT_PERIOD_TAKEN';

export const RENT_SCHEDULE_TOO_LONG_CODE = 'RENT_SCHEDULE_TOO_LONG';

const REQUEST_KEY_BYTES = 16;

const HEXADECIMAL_RADIX = 16;

const BYTE_DIGITS = 2;

/**
 * A key for one attempt to record money. Sending the same request again with
 * the same key, after a lost answer or a second press, records nothing new.
 */
export function newRequestKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(REQUEST_KEY_BYTES));

  return Array.from(bytes, (byte) =>
    byte.toString(HEXADECIMAL_RADIX).padStart(BYTE_DIGITS, '0'),
  ).join('');
}

function isNumbers(values: readonly unknown[]): values is number[] {
  return values.every((value) => typeof value === 'number');
}

function isTexts(values: readonly unknown[]): values is string[] {
  return values.every((value) => typeof value === 'string');
}

function allocationOf(value: unknown): RentAllocation | null {
  if (!isObject(value)) return null;

  const { amount, expectedRentId, receiptId } = value;

  return typeof amount === 'number' &&
    typeof expectedRentId === 'string' &&
    typeof receiptId === 'string'
    ? { amount, expectedRentId, receiptId }
    : null;
}

function suggestionOf(value: unknown): AllocationRequest | null {
  if (!isObject(value)) return null;

  const { amount, expectedRentId } = value;

  return typeof amount === 'number' && typeof expectedRentId === 'string'
    ? { amount, expectedRentId }
    : null;
}

function reductionOf(value: unknown): RentReduction | null {
  if (!isObject(value)) return null;

  const { amount, createdAt, explanation, id, updatedAt } = value;

  return typeof amount === 'number' &&
    typeof createdAt === 'string' &&
    typeof explanation === 'string' &&
    typeof id === 'string' &&
    typeof updatedAt === 'string'
    ? { amount, createdAt, explanation, id, updatedAt }
    : null;
}

function expectedRentOf(value: unknown): ExpectedRent | null {
  if (!isObject(value)) return null;

  const {
    allocatedAmount,
    amount,
    createdAt,
    dueDate,
    id,
    note,
    periodEnd,
    periodStart,
    reducedAmount,
    remainingAmount,
    updatedAt,
  } = value;

  const allocations = allOf(value.allocations, allocationOf);

  const reductions = allOf(value.reductions, reductionOf);

  const status = oneOf(RENT_STATUSES, value.status);

  if (
    typeof allocatedAmount !== 'number' ||
    !allocations ||
    typeof amount !== 'number' ||
    typeof createdAt !== 'string' ||
    typeof dueDate !== 'string' ||
    typeof id !== 'string' ||
    !isOptionalText(note) ||
    typeof periodEnd !== 'string' ||
    typeof periodStart !== 'string' ||
    typeof reducedAmount !== 'number' ||
    !reductions ||
    typeof remainingAmount !== 'number' ||
    !status ||
    typeof updatedAt !== 'string'
  ) {
    return null;
  }

  return {
    allocatedAmount,
    allocations,
    amount,
    createdAt,
    dueDate,
    id,
    note,
    periodEnd,
    periodStart,
    reducedAmount,
    reductions,
    remainingAmount,
    status,
    updatedAt,
  };
}

function receiptOf(value: unknown): RentReceipt | null {
  if (!isObject(value)) return null;

  const {
    allocatedAmount,
    amount,
    createdAt,
    id,
    note,
    receivedDate,
    unallocatedAmount,
    updatedAt,
  } = value;

  const allocations = allOf(value.allocations, allocationOf);

  const method =
    value.method === null ? null : oneOf(PAYMENT_METHODS, value.method);

  if (
    typeof allocatedAmount !== 'number' ||
    !allocations ||
    typeof amount !== 'number' ||
    typeof createdAt !== 'string' ||
    typeof id !== 'string' ||
    method === undefined ||
    !isOptionalText(note) ||
    typeof receivedDate !== 'string' ||
    typeof unallocatedAmount !== 'number' ||
    typeof updatedAt !== 'string'
  ) {
    return null;
  }

  return {
    allocatedAmount,
    allocations,
    amount,
    createdAt,
    id,
    method,
    note,
    receivedDate,
    unallocatedAmount,
    updatedAt,
  };
}

function summaryOf(value: unknown): RentSummary | null {
  if (!isObject(value)) return null;

  const {
    allocatedAmount,
    creditAmount,
    expectedAmount,
    outstandingAmount,
    overdueAmount,
    receivedAmount,
    reducedAmount,
  } = value;

  const amounts = [
    allocatedAmount,
    creditAmount,
    expectedAmount,
    outstandingAmount,
    overdueAmount,
    receivedAmount,
    reducedAmount,
  ];

  if (!isNumbers(amounts)) return null;

  const [allocated, credit, expected, outstanding, overdue, received, reduced] =
    amounts;

  if (
    allocated === undefined ||
    credit === undefined ||
    expected === undefined ||
    outstanding === undefined ||
    overdue === undefined ||
    received === undefined ||
    reduced === undefined
  ) {
    return null;
  }

  return {
    allocatedAmount: allocated,
    creditAmount: credit,
    expectedAmount: expected,
    outstandingAmount: outstanding,
    overdueAmount: overdue,
    receivedAmount: received,
    reducedAmount: reduced,
  };
}

function rentContractOf(value: unknown): RentContract | null {
  if (!isObject(value)) return null;

  const { endDate, id, rentAmount, startDate } = value;

  const property = partyOf(value.property);

  const rentFrequency = frequencyOf(value.rentFrequency);

  const room = value.room === null ? null : partyOf(value.room);

  const signers = allOf(value.signers, partyOf);

  const status = oneOf(CONTRACT_STATUSES, value.status);

  if (
    typeof endDate !== 'string' ||
    typeof id !== 'string' ||
    !property ||
    !isOptionalNumber(rentAmount) ||
    rentFrequency === undefined ||
    (room === null && value.room !== null) ||
    !signers ||
    typeof startDate !== 'string' ||
    !status
  ) {
    return null;
  }

  return {
    endDate,
    id,
    property,
    rentAmount,
    rentFrequency,
    room,
    signers,
    startDate,
    status,
  };
}

function movementOf(value: unknown): DepositMovement | null {
  if (!isObject(value)) return null;

  const { amount, createdAt, date, explanation, id, updatedAt } = value;

  const kind = oneOf(DEPOSIT_MOVEMENT_KINDS, value.kind);

  return typeof amount === 'number' &&
    typeof createdAt === 'string' &&
    typeof date === 'string' &&
    isOptionalText(explanation) &&
    typeof id === 'string' &&
    kind !== undefined &&
    typeof updatedAt === 'string'
    ? { amount, createdAt, date, explanation, id, kind, updatedAt }
    : null;
}

function depositOf(value: unknown): DepositLedger | null {
  if (!isObject(value)) return null;

  const {
    agreedAmount,
    balance,
    deductedAmount,
    receivedAmount,
    returnedAmount,
  } = value;

  const movements = allOf(value.movements, movementOf);

  return isOptionalNumber(agreedAmount) &&
    typeof balance === 'number' &&
    typeof deductedAmount === 'number' &&
    movements !== null &&
    typeof receivedAmount === 'number' &&
    typeof returnedAmount === 'number'
    ? {
        agreedAmount,
        balance,
        deductedAmount,
        movements,
        receivedAmount,
        returnedAmount,
      }
    : null;
}

function rentChangeOf(value: unknown): RentChange | null {
  if (!isObject(value)) return null;

  const {
    appliedAt,
    cancelledAt,
    createdAt,
    effectiveDate,
    id,
    newAmount,
    note,
    noticeSentDate,
    previousAmount,
    updatedAt,
  } = value;

  const status = oneOf(RENT_CHANGE_STATUSES, value.status);

  if (
    !isOptionalText(appliedAt) ||
    !isOptionalText(cancelledAt) ||
    typeof createdAt !== 'string' ||
    typeof effectiveDate !== 'string' ||
    typeof id !== 'string' ||
    typeof newAmount !== 'number' ||
    !isOptionalText(note) ||
    !isOptionalText(noticeSentDate) ||
    !isOptionalNumber(previousAmount) ||
    !status ||
    typeof updatedAt !== 'string'
  ) {
    return null;
  }

  return {
    appliedAt,
    cancelledAt,
    createdAt,
    effectiveDate,
    id,
    newAmount,
    note,
    noticeSentDate,
    previousAmount,
    status,
    updatedAt,
  };
}

function deletedPeriodOf(value: unknown): DeletedRentPeriod | null {
  const period = periodOf(value);

  if (!period || !isObject(value)) return null;

  const { expectedRentId } = value;

  return typeof expectedRentId === 'string'
    ? { ...period, expectedRentId }
    : null;
}

function scheduleOf(value: unknown): RentSchedule | null {
  if (!isObject(value)) return null;

  const { amount, automatic, dueDay, dueMonth, dueWeekday, updatedAt } = value;

  const frequency = oneOf(RENT_FREQUENCIES, value.frequency);

  return typeof amount === 'number' &&
    typeof automatic === 'boolean' &&
    isOptionalNumber(dueDay) &&
    typeof dueMonth === 'number' &&
    isOptionalNumber(dueWeekday) &&
    frequency !== undefined &&
    typeof updatedAt === 'string'
    ? { amount, automatic, dueDay, dueMonth, dueWeekday, frequency, updatedAt }
    : null;
}

function ledgerOf(value: unknown): RentLedger | null {
  if (!isObject(value)) return null;

  const contract = rentContractOf(value.contract);

  const deletedPeriods = allOf(value.deletedPeriods, deletedPeriodOf);

  const deposit = depositOf(value.deposit);

  const expectedRents = allOf(value.expectedRents, expectedRentOf);

  const receipts = allOf(value.receipts, receiptOf);

  const rentChanges = allOf(value.rentChanges, rentChangeOf);

  const schedule = value.schedule === null ? null : scheduleOf(value.schedule);

  const summary = summaryOf(value.summary);

  const suppressedPeriods = allOf(value.suppressedPeriods, periodOf);

  if (
    !contract ||
    !deletedPeriods ||
    !deposit ||
    !expectedRents ||
    !receipts ||
    !rentChanges ||
    (schedule === null && value.schedule !== null) ||
    !summary ||
    !suppressedPeriods
  ) {
    return null;
  }

  return {
    contract,
    currency: CONTRACT_CURRENCY,
    deletedPeriods,
    deposit,
    expectedRents,
    receipts,
    rentChanges,
    schedule,
    summary,
    suppressedPeriods,
  };
}

function scheduledRentOf(value: unknown): ScheduledRent | null {
  if (!isObject(value)) return null;

  const { amount, dueDate, isPartial, periodEnd, periodStart } = value;

  return typeof amount === 'number' &&
    typeof dueDate === 'string' &&
    typeof isPartial === 'boolean' &&
    typeof periodEnd === 'string' &&
    typeof periodStart === 'string'
    ? { amount, dueDate, isPartial, periodEnd, periodStart }
    : null;
}

function skippedPeriodOf(value: unknown): SkippedRentPeriod | null {
  if (!isObject(value)) return null;

  const { expectedRentId, periodEnd, periodStart } = value;

  const reason = oneOf(RENT_SKIP_REASONS, value.reason);

  return isOptionalText(expectedRentId) &&
    typeof periodEnd === 'string' &&
    typeof periodStart === 'string' &&
    reason !== undefined
    ? { expectedRentId, periodEnd, periodStart, reason }
    : null;
}

function generationOf(value: unknown): RentGeneration | null {
  if (!isObject(value)) return null;

  const entries = allOf(value.entries, scheduledRentOf);

  const skipped = allOf(value.skipped, skippedPeriodOf);

  return entries && skipped ? { entries, skipped } : null;
}

function changeUpdateOf(value: unknown): RentChangeUpdate | null {
  if (!isObject(value)) return null;

  const { amount, expectedRentId, newAmount, periodEnd, periodStart } = value;

  return typeof amount === 'number' &&
    typeof newAmount === 'number' &&
    isTexts([expectedRentId, periodEnd, periodStart]) &&
    typeof expectedRentId === 'string' &&
    typeof periodEnd === 'string' &&
    typeof periodStart === 'string'
    ? { amount, expectedRentId, newAmount, periodEnd, periodStart }
    : null;
}

function changeSkipOf(value: unknown): RentChangeSkip | null {
  if (!isObject(value)) return null;

  const { amount, expectedRentId, periodEnd, periodStart } = value;

  const reason = oneOf(RENT_CHANGE_SKIP_REASONS, value.reason);

  return typeof amount === 'number' &&
    typeof expectedRentId === 'string' &&
    typeof periodEnd === 'string' &&
    typeof periodStart === 'string' &&
    reason !== undefined
    ? { amount, expectedRentId, periodEnd, periodStart, reason }
    : null;
}

function historyEntryOf(value: unknown): RentHistoryEntry | null {
  if (!isObject(value)) return null;

  const {
    actorUserId,
    amountAfter,
    amountBefore,
    dateAfter,
    dateBefore,
    id,
    occurredAt,
    relatedId,
    subjectId,
  } = value;

  const action = oneOf(RENT_HISTORY_ACTIONS, value.action);

  const subjectType = oneOf(RENT_HISTORY_SUBJECTS, value.subjectType);

  if (
    !action ||
    !isOptionalText(actorUserId) ||
    !isOptionalNumber(amountAfter) ||
    !isOptionalNumber(amountBefore) ||
    !isOptionalText(dateAfter) ||
    !isOptionalText(dateBefore) ||
    typeof id !== 'string' ||
    typeof occurredAt !== 'string' ||
    !isOptionalText(relatedId) ||
    typeof subjectId !== 'string' ||
    !subjectType
  ) {
    return null;
  }

  return {
    action,
    actorUserId,
    amountAfter,
    amountBefore,
    dateAfter,
    dateBefore,
    id,
    occurredAt,
    relatedId,
    subjectId,
    subjectType,
  };
}

function overviewEntryOf(value: unknown): RentOverviewEntry | null {
  if (!isObject(value)) return null;

  const contract = rentContractOf(value.contract);

  const summary = summaryOf(value.summary);

  return contract && summary ? { contract, summary } : null;
}

function parseLedger(value: unknown): RentLedger | null {
  return ledgerOf(dataOf(value));
}

function parseOverview(value: unknown): RentOverviewEntry[] | null {
  return allOf(dataOf(value), overviewEntryOf);
}

function parseHistory(value: unknown): RentHistoryEntry[] | null {
  return allOf(dataOf(value), historyEntryOf);
}

function parseSuggestion(value: unknown): AllocationRequest[] | null {
  return allOf(dataOf(value), suggestionOf);
}

function parseGeneration(value: unknown): RentGeneration | null {
  return generationOf(dataOf(value));
}

export interface GeneratedRent {
  generation: RentGeneration;
  ledger: RentLedger;
}

function parseGenerated(value: unknown): GeneratedRent | null {
  const data = dataOf(value);

  if (!isObject(data)) return null;

  const generation = generationOf(data.generation);

  const ledger = ledgerOf(data.ledger);

  return generation && ledger ? { generation, ledger } : null;
}

function parseChangePreview(value: unknown): RentChangePreview | null {
  const data = dataOf(value);

  if (!isObject(data)) return null;

  const { previousAmount } = data;

  const skipped = allOf(data.skipped, changeSkipOf);

  const updates = allOf(data.updates, changeUpdateOf);

  return isOptionalNumber(previousAmount) && skipped && updates
    ? { previousAmount, skipped, updates }
    : null;
}

function accountPath(accountId: string): string {
  return `/accounts/${accountId}`;
}

function rentPath(accountId: string, contractId: string): string {
  return `${accountPath(accountId)}/contracts/${contractId}/rent`;
}

function contractPath(accountId: string, contractId: string): string {
  return `${accountPath(accountId)}/contracts/${contractId}`;
}

export function getRentOverview(
  accountId: string,
): Promise<ApiResult<RentOverviewEntry[]>> {
  return apiRequest(
    GET_METHOD,
    `${accountPath(accountId)}/rent`,
    parseOverview,
  );
}

export function getRentLedger(
  accountId: string,
  contractId: string,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(GET_METHOD, rentPath(accountId, contractId), parseLedger);
}

export function getRentHistory(
  accountId: string,
  contractId: string,
): Promise<ApiResult<RentHistoryEntry[]>> {
  return apiRequest(
    GET_METHOD,
    `${rentPath(accountId, contractId)}/history`,
    parseHistory,
  );
}

// How an amount of money would settle the oldest unpaid rent first.
export function suggestAllocation(
  accountId: string,
  contractId: string,
  amount: number,
): Promise<ApiResult<AllocationRequest[]>> {
  return apiRequest(
    GET_METHOD,
    `${rentPath(accountId, contractId)}/allocation-suggestion?amount=${String(amount)}`,
    parseSuggestion,
  );
}

export function reenableRentPeriod(
  accountId: string,
  contractId: string,
  period: DatePeriod,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    POST_METHOD,
    `${rentPath(accountId, contractId)}/suppressed-periods/re-enable`,
    parseLedger,
    { periodEnd: period.endDate, periodStart: period.startDate },
  );
}

export function previewRentSchedule(
  accountId: string,
  contractId: string,
  schedule: RentScheduleRequest,
): Promise<ApiResult<RentGeneration>> {
  return apiRequest(
    POST_METHOD,
    `${rentPath(accountId, contractId)}/schedule/preview`,
    parseGeneration,
    schedule,
  );
}

export function generateRent(
  accountId: string,
  contractId: string,
  schedule: RentScheduleRequest,
): Promise<ApiResult<GeneratedRent>> {
  return apiRequest(
    POST_METHOD,
    `${rentPath(accountId, contractId)}/schedule`,
    parseGenerated,
    schedule,
  );
}

export function setRentScheduleAutomatic(
  accountId: string,
  contractId: string,
  automatic: boolean,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    PATCH_METHOD,
    `${rentPath(accountId, contractId)}/schedule`,
    parseLedger,
    { automatic },
  );
}

export function createExpectedRent(
  accountId: string,
  contractId: string,
  fields: ExpectedRentFields,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    POST_METHOD,
    `${contractPath(accountId, contractId)}/expected-rents`,
    parseLedger,
    fields,
  );
}

export function updateExpectedRent(
  accountId: string,
  expectedRentId: string,
  changes: ExpectedRentRequest,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    PATCH_METHOD,
    `${accountPath(accountId)}/expected-rents/${expectedRentId}`,
    parseLedger,
    changes,
  );
}

export function deleteExpectedRent(
  accountId: string,
  expectedRentId: string,
): Promise<ApiResult<true>> {
  return apiRequest(
    DELETE_METHOD,
    `${accountPath(accountId)}/expected-rents/${expectedRentId}`,
    parseNothing,
    {},
  );
}

export function addRentReduction(
  accountId: string,
  expectedRentId: string,
  fields: RentReductionFields,
  requestKey: string,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    POST_METHOD,
    `${accountPath(accountId)}/expected-rents/${expectedRentId}/reductions`,
    parseLedger,
    fields,
    requestKey,
  );
}

export function updateRentReduction(
  accountId: string,
  reductionId: string,
  changes: RentReductionRequest,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    PATCH_METHOD,
    `${accountPath(accountId)}/rent-reductions/${reductionId}`,
    parseLedger,
    changes,
  );
}

export function deleteRentReduction(
  accountId: string,
  reductionId: string,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    DELETE_METHOD,
    `${accountPath(accountId)}/rent-reductions/${reductionId}`,
    parseLedger,
    {},
  );
}

export function createRentReceipt(
  accountId: string,
  contractId: string,
  fields: RentReceiptFields,
  allocations: readonly AllocationRequest[],
  requestKey: string,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    POST_METHOD,
    `${contractPath(accountId, contractId)}/rent-receipts`,
    parseLedger,
    { ...fields, allocations },
    requestKey,
  );
}

export function updateRentReceipt(
  accountId: string,
  receiptId: string,
  changes: RentReceiptRequest,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    PATCH_METHOD,
    `${accountPath(accountId)}/rent-receipts/${receiptId}`,
    parseLedger,
    changes,
  );
}

export function deleteRentReceipt(
  accountId: string,
  receiptId: string,
): Promise<ApiResult<true>> {
  return apiRequest(
    DELETE_METHOD,
    `${accountPath(accountId)}/rent-receipts/${receiptId}`,
    parseNothing,
    {},
  );
}

/**
 * A change that would leave the deposit balance negative is refused with the
 * balance it would leave. Sending that balance back as the confirmed balance
 * accepts it.
 */
export function addDepositMovement(
  accountId: string,
  contractId: string,
  fields: DepositMovementFields,
  requestKey: string,
  confirmedBalance: number | null = null,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    POST_METHOD,
    `${contractPath(accountId, contractId)}/deposit-movements`,
    parseLedger,
    confirmedBalance === null ? fields : { ...fields, confirmedBalance },
    requestKey,
  );
}

export function deleteDepositMovement(
  accountId: string,
  movementId: string,
  confirmedBalance: number | null = null,
): Promise<ApiResult<true>> {
  const query =
    confirmedBalance === null
      ? ''
      : `?confirmedBalance=${String(confirmedBalance)}`;

  return apiRequest(
    DELETE_METHOD,
    `${accountPath(accountId)}/deposit-movements/${movementId}${query}`,
    parseNothing,
    {},
  );
}

export function proposeRentChange(
  accountId: string,
  contractId: string,
  fields: RentChangeFields,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    POST_METHOD,
    `${contractPath(accountId, contractId)}/rent-changes`,
    parseLedger,
    fields,
  );
}

function rentChangePath(accountId: string, rentChangeId: string): string {
  return `${accountPath(accountId)}/rent-changes/${rentChangeId}`;
}

export function previewRentChange(
  accountId: string,
  rentChangeId: string,
): Promise<ApiResult<RentChangePreview>> {
  return apiRequest(
    GET_METHOD,
    `${rentChangePath(accountId, rentChangeId)}/preview`,
    parseChangePreview,
  );
}

// Applies the change to exactly the entries the preview showed; refused when they are no longer the same.
export function applyRentChange(
  accountId: string,
  rentChangeId: string,
  expectedRentIds: readonly string[],
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    POST_METHOD,
    `${rentChangePath(accountId, rentChangeId)}/apply`,
    parseLedger,
    { expectedRentIds },
  );
}

export function cancelRentChange(
  accountId: string,
  rentChangeId: string,
): Promise<ApiResult<RentLedger>> {
  return apiRequest(
    POST_METHOD,
    `${rentChangePath(accountId, rentChangeId)}/cancel`,
    parseLedger,
    {},
  );
}
